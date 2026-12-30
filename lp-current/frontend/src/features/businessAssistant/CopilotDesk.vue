<script setup>
import { ref, nextTick, watch, computed, onMounted, onScopeDispose } from "vue";
import { Paperclip, Grid, DataAnalysis, Warning, View, Box, SetUp, Document, ArrowRight, Top, Plus, Clock, FolderOpened, DocumentCopy, Check, Delete, User, Ship, Tickets, Lock, EditPen, Right, Connection, RefreshLeft, ChatDotRound } from "@element-plus/icons-vue";
import { bill, letter } from "../../i18n/copilot";
import { useCopilot } from "./useCopilot";
import AssistantModes from "../lpAssistant/AssistantModes.vue";
import { useI18n } from "vue-i18n";
import AssistantMark from "./AssistantMark.vue";
import TrackingTaskCard from "./TrackingTaskCard.vue";
import RecordPicker from "./RecordPicker.vue";
import CopilotWorkflow from "./CopilotWorkflow.vue";
import CopilotOutcome from "./CopilotOutcome.vue";
import { toolGroups } from "../../i18n/operations";
import { currentLocale } from "../../i18n";
import { identityText } from "../../i18n/identityMessages.js";
import { useBookingEntry } from "../../services/bookingEntry.js";
import { finished } from "./trackingRows";
defineOptions({inheritAttrs:false});
const { showBookingConsent, openBooking } = useBookingEntry();
const {c,d,words,clarify,attach,context,retryTracking,toolsOpen,allowed,execute,tracking,canTrack,threads,active,room,conversation,historyOpen,picking,locked,busy,saving,checking,error,review,example,
 newChat,switchTo,forget,send,interrupt,records,mapSelection,preview,confirm,reviewed,cancelReview}=useCopilot();
const filePicker=ref(null),dragging=ref(false);
function dropped(event){
 dragging.value=false;
 if(event.dataTransfer.files?.length)attach(event.dataTransfer.files);
}
function fileChosen(event){
 if(event.target.files?.length)attach(event.target.files);
 event.target.value="";
}
const empty=computed(()=>conversation.value.length===0);
const editor=ref(null),log=ref(null),copied=ref(-1),panel=ref(null);
const { t: deskText } = useI18n();
const guideIcons=[Connection, Ship, Lock];
const quickTools={insights:DataAnalysis,arrivals:Clock,stale:Warning,visibility:View};
const groupIcons=[DataAnalysis,Document,SetUp,Box];
const nextActions=m=>m.kind==="tracking"&&finished(m.job.task)?["issues","notify","export","visibility","summary"]:m.card?.next||[];
function resume(m){
 if(locked.value||review.value||m.job.followed)return;
 m.job.followed=true;
 execute(m.job.after,m,null,true);
}
watch([active,locked,()=>conversation.value.at(-1)?.job?.task?.status],()=>{
 const m=conversation.value.at(-1);
 if(m?.kind==="tracking"&&m.job.after?.length&&m.job.task?.status==="COMPLETED")resume(m);
},{flush:"post"});
let copyTimer;
function align(){nextTick(()=>{if(log.value)log.value.scrollTop=log.value.scrollHeight})}
watch([active,()=>conversation.value.length,busy,error,picking],align);
onMounted(align);
onScopeDispose(()=>clearTimeout(copyTimer));
function fill(s){
 room.value.draft=s;
 nextTick(()=>editor.value?.focus());
}
function enter(event){
 if(event.isComposing||event.keyCode===229||event.shiftKey)return;
 event.preventDefault();
 send();
}
function retry(i){const prev=conversation.value.slice(0,i).reverse().find(m=>m.role==="user");if(prev)fill(prev.text)}
async function copy(msg){
 try{await navigator.clipboard.writeText(msg.text);copied.value=msg.id;
 clearTimeout(copyTimer);copyTimer=setTimeout(()=>copied.value=-1,1600)}catch{window.getSelection()?.selectAllChildren(document.getElementById("lp-reply-"+msg.id))}
}
function parts(line){return line.split("**")}
const mapping=m=>m.kind==="selection"&&m===conversation.value.at(-1)&&m.clients?.length&&m.owners;
const mapped=m=>m.owners.every(id=>m.clients.some(x=>x.id===id))&&new Set(m.owners).size===m.clients.length;
const rowsFor=m=>m.plan?.rows||m.rows;
const clientsFor=m=>m.plan?.clients||m.clients;
const userFor=(m,i)=>clientsFor(m)[m.plan.owners[i]];
const navTicket=x=>({name:"business-shipments-detail",params:{shipmentId:x.shipmentId}});
</script>

<template>
 <main ref="panel" class="lp-copilot" @dragover.prevent="dragging=canTrack()&&!locked" @dragleave.self="dragging=false" @drop.prevent="dropped" :class="{'in-chat':!empty}" :aria-label="c.title">
  <div v-if="dragging" class="drop-mask" @dragleave="dragging=false"><el-icon><Paperclip/></el-icon>{{d.drop}}</div>
  <div class="copilot-top">
      <AssistantModes />
    <nav>
      <button class="ops-launch" :aria-label="d.title" :disabled="locked" @click="toolsOpen=true"><el-icon><Grid/></el-icon><span>{{d.title}}</span></button>
      <button class="utility" @click="historyOpen=true" :aria-label="c.history"><el-icon><Clock /></el-icon><span>{{c.history}}</span></button>
      <button class="new-chat" @click="newChat" :disabled="locked"><el-icon><Plus /></el-icon>{{c.newChat}}</button>
    </nav>
  </div>
  <div class="chat-surface">
    <section v-if="empty" class="intro">
      <header class="desk-banner">
          <h1>{{deskText("lpAssistant.actTitle")}}</h1>
          <p>{{deskText("lpAssistant.actHint")}}</p>
      </header>
    </section>
    <section v-else class="dialog-log" ref="log" role="log" aria-live="polite" :aria-label="c.msg">
      <div class="transcript">
        <article v-for="(m,k) in conversation" :key="m.id" :class="['message',m.role]">
          <template v-if="m.role==='assistant'">
            <span class="avatar"><AssistantMark/></span>
            <div class="reply">
              <div class="byline"><strong>LP Copilot</strong><small v-if="m.source">{{m.source}}</small></div>
              <details v-if="m.trace?.steps?.length" class="run-log">
                <summary>{{d.toolTrace}} · {{m.trace.steps.map(x=>d.tools[x]).join(" → ")}} <small v-if="m.trace.ms">{{(m.trace.ms/1000).toFixed(1)}} s</small></summary>
                <div v-if="m.trace.customer||m.trace.count!=null">{{m.trace.customer}} <template v-if="m.trace.count!=null"> · {{d.rows(m.trace.count)}}</template></div>
                <div v-for="(id,index) in m.trace.steps" :key="id">{{index+1}} · {{d.tools[id]}}</div>
              </details>
              <div class="prose" :id="'lp-reply-'+m.id">
                <p v-for="(line,i) in m.text.split(/\n+/)" :key="i"><template v-for="(part,j) in parts(line)" :key="j"><strong v-if="j%2">{{part}}</strong><template v-else>{{part}}</template></template></p>
              </div>
              <div v-if="m.options?.length && m===conversation.at(-1)" class="clarification" :aria-label="words.suggestions">
                <button v-for="(choice,i) in m.options" :key="i" :disabled="locked" @click="clarify(m,choice)">
                  <b>{{i+1}}</b><span>{{choice.label}}</span>
                </button>
                <button class="defer" :disabled="locked" @click="send(words.later)">{{words.later}}</button>
              </div>
              <template v-if="m.kind==='desk'">
                <CopilotOutcome v-for="(part,pos) in m.cards||[m.card]" :key="pos" :part="part" :d="d" :disabled="locked || (part.type==='choose' && m!==conversation.at(-1))"
                  @act="(action,customer)=>execute(action,m,customer)" @align="m===conversation.at(-1)&&align()"/>
              </template>
              <CopilotWorkflow v-if="m.kind==='workflow'" :job="m.job" :disabled="locked" @align="m===conversation.at(-1)&&align()"/>
              <TrackingTaskCard @retry="retryTracking" v-if="m.kind==='tracking'" :job="m.job" :c="tracking" :disabled="locked"
                @again="send(tracking.start)" @align="m===conversation.at(-1)&&align()"/>
              <div v-if="m.job?.after?.length&&!m.job.followed" class="ops-next">
                {{d.future}} · {{m.job.after.map(x=>d.tools[x]).join(" → ")}}
                <el-button v-if="finished(m.job.task)" link type="primary" @click="resume(m)" :disabled="locked">{{d.run}}</el-button>
              </div>
              <section v-if="m.kind==='list'||m.kind==='selection'||m.kind==='plan'||m.kind==='detail'" class="inline-results">
                <div class="results-title">
                  <strong>{{m.kind==='list'?c.listTitle:m.kind==='detail'?c.track:m.plan?c.review:c.attachTitle}}</strong>
                  <span>{{ rowsFor(m).length }} {{c.units}}<template v-if="clientsFor(m)?.length"> · {{clientsFor(m).length}} {{c.orgs}}</template></span>
                  <em v-if="m.plan">{{m.plan.id===room.plan?.id?c.draft:c.readOnly}}</em>
                </div>
                <div v-if="m.kind==='selection'&&m.clients.length" class="alias-list">
                  <span v-for="(x,i) in m.clients" :key="x.id"><b>{{letter(i)}}</b>{{x.displayName}} · {{x.username}}</span>
                </div>
                <div class="table-scroll">
                  <table>
                    <thead><tr><th>#</th><th>{{c.number}}</th><th>{{m.plan?c.target:c.status}}</th><th v-if="m.plan || mapping(m)">{{c.recipient}}</th></tr></thead>
                    <tbody>
                      <tr v-for="(x,i) in rowsFor(m)" :key="x.shipmentId">
                        <td>{{m.kind==='detail'?'—':(m.kind==='list'?'':'T')+(i+1)}}</td>
                        <td><RouterLink :to="navTicket(x)">{{bill(x)}}</RouterLink><small>{{x.carrier}}</small></td>
                        <template v-if="m.plan"><td><b>{{ letter(m.plan.owners[i]) }}</b>{{userFor(m,i).displayName}}</td><td>{{userFor(m,i).username}}</td></template>
                        <td v-else>{{x.trackingStatus||c.untagged}}<small v-if="x.portOfLoading||x.portOfDischarge">{{x.portOfLoading}} → {{x.portOfDischarge}}</small></td>
                        <td v-if="mapping(m)">
                          <select v-model="m.owners[i]" :aria-label="c.recipient+' T'+(i+1)" class="lp-owner" :disabled="locked">
                            <option disabled value="">{{ c.customers }}</option>
                            <option v-for="(x,j) in m.clients" :key="x.id" :value="x.id">{{letter(j)}} · {{x.username}}</option>
                          </select>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div v-if="mapping(m)" class="map-action">
                  <small>{{ deskText("lpAssistant.mappingHint") }}</small>
                  <el-button type="primary" :disabled="locked || !mapped(m)" @click="mapSelection(m)">{{deskText("lpAssistant.mapButton")}}</el-button>
                </div>
                <div v-if="m.plan && m===conversation.at(-1) && m.plan.id===room.plan?.id" class="approve">
                  <small>{{c.publishNote}}</small>
                  <el-button type="primary" :disabled="locked" :loading="checking" @click="preview">{{c.preview}} <el-icon><Right/></el-icon></el-button>
                  <el-alert v-if="error" :title="error" type="error" :closable="false" />
                </div>
                <RouterLink v-if="m.kind==='list'" class="result-link" :to="{name:'business-shipments'}">{{c.list}} <el-icon><ArrowRight/></el-icon></RouterLink>
              </section>
              <div class="follow-actions">
                <button class="chip" v-for="id in nextActions(m).filter(allowed)" :key="id" :disabled="locked" @click="execute(id,m)">{{d.tools[id]}}</button>
                <button v-if="m.action==='list'" class="chip" :disabled="locked" @click="send(c.tools[1])"><el-icon><Ship/></el-icon>{{c.track}}</button>
                <template v-if="m.action==='select'||m.action==='allocation'">
                  <button class="chip" :disabled="locked" @click="picking=room.tickets.length?'clients':'bills'"><el-icon><FolderOpened/></el-icon>{{room.tickets.length?c.change:c.attach}}</button>
                  <button v-if="example" class="chip" :disabled="locked" @click="fill(example)">{{c.sample}}<el-icon><Top/></el-icon></button>
                </template>
                <button v-if="m.retry" class="chip" @click="retry(k)"><el-icon><RefreshLeft/></el-icon>{{c.retry}}</button>
                <button v-if="m.text" class="icon-btn" :title="copied===m.id?c.copied:c.copy" :aria-label="c.copy" @click="copy(m)"><el-icon><Check v-if="copied===m.id"/><DocumentCopy v-else/></el-icon></button>
              </div>
            </div>
          </template>
          <template v-else>
            <button class="icon-btn" :aria-label="c.use" :title="c.use" :disabled="locked" @click="fill(m.text)"><el-icon><EditPen/></el-icon></button>
            <div class="bubble">{{m.text}}</div>
          </template>
        </article>
        <div v-if="busy" class="message pending"><span class="avatar"><AssistantMark/></span><strong>{{busy}}</strong><i/><i/><i/></div>
      </div>
    </section>
    <div class="composer-zone">
      <div v-if="room.file||context.customer||context.rows?.length" class="context-line">
        <span v-if="context.customer"><el-icon><User/></el-icon>{{context.customer.displayName}}</span>
        <span v-if="context.rows?.length"><el-icon><Tickets/></el-icon>{{context.rows.length}} {{c.units}}</span>
        <button v-if="room.file" @click="room.file=null"><el-icon><Paperclip/></el-icon>{{room.file.name}} ×</button>
      </div>
      <div class="compose-rim">
        <div class="composer">
          <el-input ref="editor" v-model="room.draft" maxlength="800" resize="none" :autosize="{minRows:2,maxRows:5}" type="textarea"
            :aria-label="c.prompt" :placeholder="empty?c.prompt:c.follow" @keydown.enter="enter"/>
          <div class="compose-tools">
            <input type="file" ref="filePicker" hidden accept=".xlsx,.xls,.csv,.txt,.png,.jpg,.jpeg,.webp" @change="fileChosen"/>
            <button v-if="canTrack()" class="tool file-btn" :aria-label="d.files" :title="d.files" :disabled="locked" @click="filePicker.click()"><el-icon><Paperclip/></el-icon></button>
            <button class="tool" :class="{attached:room.tickets.length}" :disabled="locked" @click="picking='bills'"><el-icon><Tickets/></el-icon>{{c.tickets}}<span v-if="room.tickets.length">{{room.tickets.length}}</span></button>
            <button class="tool" :class="{attached:room.clients.length}" :disabled="locked" @click="picking='clients'"><el-icon><User/></el-icon>{{c.customers}}<span v-if="room.clients.length">{{room.clients.length}}</span></button>
            <button v-if="canTrack()" class="tool track-tool" :disabled="locked" @click="send(tracking.start)"><el-icon><Ship/></el-icon>{{tracking.tool}}</button>
            <span class="keyhint">{{c.helper}}</span>
            <button class="send" v-if="busy" :title="c.stop" :aria-label="c.stop" @click="interrupt"><i/></button>
            <button v-else class="send" :disabled="(!room.draft.trim()&&!room.file)||locked" :aria-label="c.send" :title="c.send" @click="send()"><el-icon><Top/></el-icon></button>
          </div>
        </div>
      </div>
      <div v-if="empty" class="ops-quick">
        <template v-for="(symbol,id) in quickTools" :key="id"><button v-if="allowed(id)" @click="execute(id)"><el-icon><component :is="symbol"/></el-icon>{{d.tools[id]}}</button></template>
        <button @click="toolsOpen=true">{{d.tools.capabilities}} <el-icon><ArrowRight/></el-icon></button>
      </div>
      <div v-if="empty" class="starters">
        <button v-for="(item,i) in c.quick" :key="item[0]" @click="send(c.tools[i])">
          <span class="starter-symbol"><el-icon><component :is="guideIcons[i]"/></el-icon></span>
          <span><strong>{{item[0]}}</strong><small>{{item[1]}}</small></span>
          <el-icon><ArrowRight/></el-icon>
        </button>
      </div>
    </div>
  </div>
  <div class="safety"><el-icon><Lock/></el-icon>{{c.privacy}}</div>
  <el-dialog v-model="toolsOpen" append-to-body destroy-on-close width="min(820px,95vw)" top="6vh" class="op-library" :title="d.title">
    <div class="ops-body">
      <div class="ops-header"><AssistantMark/><div><strong>{{d.chooseOps}}</strong><small>{{d.scope}}</small></div></div>
      <template v-for="(group,i) in toolGroups" :key="i">
        <section v-if="group.some(allowed)">
          <h3><el-icon><component :is="groupIcons[i]"/></el-icon>{{d.groups[i]}}</h3>
          <div>
            <template v-for="id in group.filter(allowed)" :key="id">
              <a v-if="id==='booking' && !locked" href="/oidc/booking" target="_blank" rel="noopener noreferrer"
                 :aria-describedby="showBookingConsent ? 'assistant-booking-consent' : undefined" @click="openBooking">{{ d.tools[id] }}</a>
              <button v-else :disabled="locked" @click="execute(id)">{{d.tools[id]}}</button>
            </template>
          </div>
          <small v-if="showBookingConsent && group.includes('booking') && allowed('booking')" id="assistant-booking-consent">
            {{ identityText("bookingConsent",currentLocale) }}
          </small>
        </section>
      </template>
      <aside><strong>{{d.ask}}</strong>
        <button v-for="q in d.demo" :key="q" @click="toolsOpen=false;fill(q)">{{q}} <el-icon><EditPen/></el-icon></button>
      </aside>
    </div>
  </el-dialog>
  <RecordPicker v-if="picking" :initial="room" :c="c" :focus="picking" @close="picking=''" @apply="records"/>
  <el-drawer v-model="historyOpen" append-to-body :title="c.history" size="min(385px,94vw)" class="lp-chat-history">
    <div class="history-body">
      <p>{{c.saved}}</p>
      <div v-if="!threads.some(x=>x.messages.length)" class="no-chat">{{c.empty}}</div>
      <div v-for="x in threads.filter(x=>x.messages.length)" :key="x.id" :class="{current:active===x.id}">
        <button :disabled="locked" @click="switchTo(x.id)"><el-icon><ChatDotRound/></el-icon><span>{{(x.messages.find(m=>m.role==='user')||x.messages[0]).text}}</span></button>
        <button :disabled="locked" :title="c.clear" :aria-label="c.clear" @click="forget(x.id)"><el-icon><Delete/></el-icon></button>
      </div>
    </div>
  </el-drawer>
  <el-dialog v-if="review" :model-value="true" append-to-body class="copilot-pick" width="min(805px,95vw)" :title="c.review"
    :close-on-click-modal="false" :show-close="!saving" :close-on-press-escape="!saving" @close="cancelReview">
    <div class="review-body">
      <p>{{c.reviewHint}}</p>
      <div class="table-scroll"><table>
        <thead><tr><th>#</th><th>{{c.number}}</th><th>{{c.target}}</th><th>{{c.recipient}}</th><th>{{deskText('lpAssistant.agentAccount')}}</th></tr></thead>
        <tbody><tr v-for="(x,i) in review.rows" :key="x.shipmentId">
          <td>T{{i+1}}</td><td>{{x.referenceNo}} · {{x.carrier}}</td><td>{{x.displayName}}</td><td>{{x.username}}</td><td>{{x.agentUsername || '—'}}</td>
        </tr></tbody>
      </table></div>
      <p>{{review.publish?c.publishNote:c.draftNote}}</p>
      <el-checkbox v-model="reviewed" :disabled="saving" class="lp-review-check">
        {{ deskText(review.publish?'lpAssistant.checkPublish':'lpAssistant.checkDraft',{count:review.rows.length}) }}
      </el-checkbox>
    </div>
    <template #footer>
      <el-button :disabled="saving" @click="cancelReview">{{c.cancel}}</el-button>
      <el-button type="primary" :disabled="!reviewed || saving" :loading="saving" @click="confirm">{{review.publish?c.confirm:c.saveDraft}}</el-button>
    </template>
  </el-dialog>
 </main>
</template>

<style scoped src="./copilot.css"></style>
<style scoped>
.lp-owner {background:var(--color-surface);color:inherit;border:1px solid var(--color-border-strong);border-radius:4px;max-width:210px;padding:7px}
.map-action {display:flex;align-items:center;gap:12px;justify-content:space-between;flex-wrap:wrap;padding:12px 14px}
.map-action small {color:var(--color-secondary)}
.lp-review-check { max-width:100%;height:auto;line-height:1.5;align-items:flex-start }
.lp-review-check :deep(.el-checkbox__label) {white-space:normal;line-height:1.45}
</style>
<style scoped>
.lp-copilot{--content:1030px;background:#f6f9fd}
.lp-copilot.in-chat{background:#f8fafd}
.lp-copilot .intro{max-width:1080px;text-align:left;padding-inline:26px}
.lp-copilot .intro h1{font-size:clamp(24px,2.25vw,36px);letter-spacing:-.04em;margin-top:9px}
.lp-copilot .intro h1 span{background:none;color:#285cd7}
.intro-kicker{font-weight:700;letter-spacing:.14em;font-size:12px;color:#617ca3}
.lp-copilot .compose-rim{box-shadow:0 4px 20px #1838680c;background:#c7d9f4}
.lp-copilot .compose-rim:focus-within{background:#719aef;box-shadow:0 0 0 3px #e3ecff}
.context-line,.context-line span,.lp-copilot .context-line button,.drop-mask{display:flex;align-items:center;gap:6px}
.context-line{padding:0 0 7px;font-size:12px;overflow:auto}
.context-line span,.lp-copilot .context-line button{background:#e6efff;padding:4px 10px;border-radius:7px;color:#2854a1;white-space:nowrap}
.context-line .el-icon{font-size:14px}
.run-log{color:#627798;font-size:12px;line-height:1.85;margin:2px 0 6px}
.run-log summary{cursor:pointer;color:#42689f}
.run-log small{margin-left:8px}
.run-log[open]{padding:8px 14px;background:#ecf2fb;border-radius:8px}
.drop-mask{position:absolute;inset:12px;z-index:20;background:#f5f9fff5;justify-content:center;color:#2a5bc3;border:2px dashed #7aa5ea;border-radius:16px}
.drop-mask *{pointer-events:none}
@media(max-width:760px){.lp-copilot .intro{padding-inline:18px}.lp-copilot .compose-tools{flex-wrap:wrap}.lp-copilot .compose-tools .keyhint{display:none}}
@media(max-width:425px){.lp-copilot .compose-tools .track-tool{display:none}}
.copilot-top .ops-launch{color:#2658dc;border:1px solid #cedeFF;background:linear-gradient(105deg,#eaf3ff,#f2f1ff);font-weight:600}
.ops-quick,.ops-quick button,.ops-body h3,.ops-header,.ops-body aside button{display:flex;align-items:center;gap:7px}
.ops-quick{margin:16px auto 0;justify-content:center;flex-wrap:wrap}
.ops-quick button{color:#425779;padding:6px 12px;font-size:13px;border-radius:7px}
.ops-quick .el-icon,.ops-quick button:last-child,.ops-body h3 .el-icon{color:#366ce8}
.ops-quick button:hover{background:#e6edff}
.ops-next{color:#4265ad;font-size:13px;margin:10px 0}
.ops-body{max-height:calc(88dvh - 84px);overflow:auto;padding:0 12px 6px;scrollbar-width:thin}
.ops-header{color:#21365e;border-radius:12px;background:linear-gradient(110deg,#eff6ff,#f3f1ff);padding:12px 16px;gap:12px}
.ops-header>svg{width:35px;height:35px}
.ops-header small{display:block;color:#60769c;margin-top:4px;font-size:12px}
.ops-body h3{font-size:14px;color:#1c3658;margin:18px 0 9px}
.ops-body section>div{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}
.ops-body :is(button,a){cursor:pointer;font:inherit;font-size:14px;color:#294269;background:#fff;text-align:left;padding:10px 12px;border:1px solid #dde6f6;border-radius:8px;text-decoration:none}
.ops-body :is(button,a):is(:hover,:focus-visible){background:#f1f6ff;color:#1659df;border-color:#adc4f7}
#assistant-booking-consent{display:block;color:#52688d;margin-top:6px;font-size:12px;line-height:1.5}
.ops-body aside{margin-top:20px;display:grid;border-top:1px solid #e5edfa;padding-top:14px}
.ops-body aside strong{margin-bottom:6px;color:#1e3557}
.ops-body aside button{border:0;font-size:13px;color:#3c5b90;padding:6px 0}
@media(max-width:640px){.ops-body{padding:0 3px}.ops-body section>div{grid-template-columns:repeat(2,minmax(0,1fr))}.ops-quick{gap:0;margin-top:6px}.ops-quick button{padding:6px;font-size:12px}.ops-body button{font-size:13px;padding:9px}.ops-header{padding:10px}}
@media(max-width:440px){.ops-launch span{display:none}}
</style>

<style scoped src="../lpAssistant/desk.css"></style>
