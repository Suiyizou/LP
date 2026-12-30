// Use the same SFC compiler and TypeScript as the candidate frontend.
import { createRequire } from "node:module";
import { resolve } from "node:path";

const fromApp = createRequire(new URL("../../frontend/package.json", import.meta.url));
const { parse, compileScript, compileTemplate } = fromApp("@vue/compiler-sfc");
const ts = fromApp("typescript");
const macros = new Set(["defineProps", "defineEmits", "defineExpose", "defineOptions",
  "defineSlots", "defineModel", "withDefaults", "definePage"]);

// Check original scripts together. Vue setup and ordinary script share the
// module bindings, while template loops and slots are scoped by compileTemplate.
export async function lintVueScriptSources(sources) {
  const results = [], skipped = [];
  const options = { noEmit: true, skipLibCheck: true, noResolve: true, types: [],
    module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext };
  const host = ts.createCompilerHost(options);
  const read = host.readFile.bind(host);
  const files = new Map();
  const entries = sources.map(({ file, source }, index) => {
    const name = resolve(file + ".ts");
    const id = "v" + index;
    const messages = [];
    function error(ruleId, message, loc) {
      messages.push({ ruleId, severity: 2, message, line: loc?.line ?? 1, column: loc?.column ?? 1 });
    }
    const { descriptor: d, errors } = parse(source, { filename: file });
    for (const issue of errors) error("vue/parse", issue.message, issue.loc?.start);
    const scripts = [d.script, d.scriptSetup].filter(Boolean).sort((a,b) => a.loc.start.offset - b.loc.start.offset);
    // vue-tsc owns typed SFCs, including their template expressions.
    if (scripts.some(block => block.lang && block.lang !== "js")) {
      skipped.push(file);
      return { filePath: file, name, messages, error };
    }
    if (scripts.length) {
      let text = "";
      let end = 0;
      for (const block of scripts) {
        text += source.slice(end, block.loc.start.offset).replace(/[^\n]/g, " ") + block.content;
        end = block.loc.end.offset;
      }
      files.set(name, text + "\nexport {}");
    }
    if (d.scriptSetup && d.template && !errors.length) {
      try {
        const bindings = compileScript(d, { id }).bindings;
        const template = compileTemplate({ source: d.template.content, filename: file, id,
          compilerOptions: { bindingMetadata: bindings, isTS: d.scriptSetup.lang === "ts" } });
        for (const e of template.errors) error("vue/template", e.message, e.loc?.start);
        const ast = ts.createSourceFile(name, template.code, ts.ScriptTarget.Latest, true);
        const unknown = new Set();
        function visit(node) {
          if (ts.isPropertyAccessExpression(node) && node.expression.getText(ast) === "_ctx") {
            const key = node.name.text;
            if (!key.startsWith("$") && !Object.hasOwn(bindings, key)) unknown.add(key);
          }
          ts.forEachChild(node, visit);
        }
        visit(ast);
        for (const key of unknown) error("vue-bindings/setup", "Missing setup binding: " + key, d.template.loc.start);
      } catch (e) { error("vue/compile", e.message, e.loc?.start); }
    }
    return { filePath: file, name, messages, error };
  });
  host.readFile = name => files.get(resolve(name)) ?? read(name);
  const program = ts.createProgram([...files.keys()], options, host);
  for (const entry of entries) {
    const file = program.getSourceFile(entry.name);
    if (file) {
      for (const d of [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)]) {
        if (d.code >= 2000 && ![2304, 2552, 18004, 2580, 2591].includes(d.code)) continue;
        const ident = file.text.slice(d.start, d.start + d.length);
        if (macros.has(ident)) continue;
        const point = file.getLineAndCharacterOfPosition(d.start);
        entry.error(d.code < 2000 ? "vue/parse" : "no-undef",
          ts.flattenDiagnosticMessageText(d.messageText, "\n"),
          { line: point.line + 1, column: point.character + 1 });
      }
    }
    if (entry.messages.length) results.push({ filePath: entry.filePath, messages: entry.messages,
      fatalErrorCount: entry.messages.filter(m => m.ruleId === "vue/parse").length,
      errorCount: entry.messages.length, warningCount: 0 });
  }
  return { checked: entries.length - skipped.length, skipped, results };
}

