"""Package two Vue chunks against the frozen shipping release. Fail closed on drift."""
import hashlib
import json
from pathlib import Path
import re
import shutil
import sys

HERE = Path(__file__).resolve().parent
TEMP = HERE.parents[1] / 'tmp'
ARCHIVE = TEMP / 'shipment-assignment-round2-20261212'
SOURCE = TEMP / 'shipment-assignment-release-20261211'
WORK = TEMP / 'forecast-workbench-20261215'
RELEASE = '/srv/forecast-workbench/20261215'
SITES = {
    'lp': ('source', 18081, 'WorkspaceNavigation', 'd98ccf675c47801e23ce3361a68fba8d3dc483ecdc2667bbcbfd757a43b65618'),
    'drewes': ('source-drewes', 18091, 'adminApi', 'c59b0fd82336a21f32d774231fabaaf79d1ab80ec06d4b1d364a3fcb90befe3c')
}

def sha(data):
    return hashlib.sha256(data).hexdigest()

def read(path):
    return json.loads(path.read_text('utf8'))

def save(path, content):
    path.write_bytes(content.encode('utf8'))

def scopes(body):
    return list(dict.fromkeys(re.findall(r'data-v-([a-f0-9]{8})',body)))

def normalized(key):
    key = key.replace('\\','/').split('/node_modules/')[-1]
    return re.sub(r'-[\w-]{8}(\.[^.]+)$',r'\1',key)

def assets(path):
    result={}
    for name,item in read(path/'.vite/manifest.json').items():
        key = (normalized(name), tuple(normalized(dep) for dep in item.get('imports',[])))
        assert key not in result, key
        result[key] = [item['file'], *item.get('css',[]), *item.get('assets',[])]
    return result

def package(site,local):
    src,port,nav,index_digest = SITES[site]
    original = SOURCE/src/'frontend/dist'
    build = WORK/site/'frontend/dist'
    out = WORK/site/('local' if local else 'release')
    out.mkdir(exist_ok=True)
    root = out.as_posix() if local else RELEASE
    active = read(ARCHIVE/f'{site}-frontend-closure.json')['activeHashes']
    index = (ARCHIVE/'payload'/site/'frontend/index.html').read_bytes()
    assert sha(index)==index_digest
    baseline, candidate = assets(original), assets(build)
    assert baseline.keys()==candidate.keys()
    remap = {}
    for key,old in baseline.items():
        for first,second in zip(old,candidate[key],strict=True):
            assert normalized(first)==normalized(second)
            if first!=second:
                assert remap.setdefault(Path(second).name,Path(first).name)==Path(first).name
    matches = re.compile('|'.join(map(re.escape,remap)))
    def normalize(body):
        return matches.sub(lambda m:remap[m[0]],body)
    style_ids={}
    for new,old in remap.items():
        if not old.endswith('.css'): continue
        a=(original/'assets'/old).read_text('utf8')
        b=(build/'assets'/new).read_text('utf8')
        for before,after in zip(scopes(a),scopes(b),strict=True):
            style_ids[after]=before
            b=b.replace(after,before)
        assert a==b,old
    changes={}
    for new,old in remap.items():
        if not old.endswith('.js'): continue
        a=(original/'assets'/old).read_text('utf8')
        b=normalize((build/'assets'/new).read_text('utf8'))
        if a==b: continue
        # Never substitute the LP public/booking customisation.
        if site=='lp' and old.startswith('usePublicReveal-'): continue
        assert old.startswith(('WorkbenchPortal-',nav+'-')),old
        assert sha((original/'assets'/old).read_bytes())==active['assets/'+old]
        for after,before in style_ids.items():
            b=b.replace('data-v-'+after,'data-v-'+before)
        assert scopes(a)==scopes(b)
        def signature(body):
            return sorted(x.strip().split(' as ')[-1] for block in re.findall(r'export\s*\{([^}]+)\}',body) for x in block.split(','))
        assert signature(a)==signature(b)
        assert sorted(re.findall('from"([^"]+)"',a))==sorted(re.findall('from"([^"]+)"',b))
        name=old.split('-')[0]+'-forecast-'+sha(b.encode())[:12]+'.js'
        changes['/assets/'+old]='/assets/'+name
        save(out/name,b)
    assert len(changes)==2
    html=index.decode('utf8')
    existing=re.search('<script type="importmap">(.*?)</script>',html)
    if existing:
        anchor=existing[0]
        imports=json.loads(existing[1])['imports']
    else:
        anchor=re.search(r'<script type="module" crossorigin src="/assets/index-[\w-]+\.js"></script>',html)[0]
        imports={}
    assert html.count(anchor)==1 and not set(imports).intersection(changes)
    imports.update(changes)
    body='<script type="importmap">'+json.dumps(dict(imports=imports),separators=(',',':'))+'</script>'
    if not existing:body+=anchor
    encoding='$forecast_'+site+'_encoding'
    save(out/'encoding.conf','map $http_accept '+encoding+' {\n    default $http_accept_encoding;\n    ~*text/html "";\n}\n')
    save(out/'index.conf',f"""proxy_set_header Accept-Encoding {encoding};
sub_filter '{anchor}' '{body}';
""")
    headers='add_header Strict-Transport-Security "max-age=63072000" always;' if site=='lp' else ''
    routes=(HERE/'routes.conf.in').read_text('utf8').replace('__ROOT__',root).replace('__SITE_HEADERS__',headers)
    routes=routes.replace('__AUTH_PORT__',str(19230+(site=='drewes') if local else port))
    routes=routes.replace('__FORECAST_PORT__',str(19430+(site=='drewes') if local else 18636))
    for url in changes.values():
        routes+=f'\nlocation = {url} {{\n    alias {root}/{Path(url).name};\n    default_type application/javascript;\n    expires 30d;\n}}\n'
    save(out/'routes.conf',routes)
    for name in ('session.js','return.css'):shutil.copyfile(HERE/name,out/name)
    save(out.parent/'changes.json',json.dumps(changes,indent=2))
    print(site,'QA' if local else 'release',changes)

if __name__=='__main__':
    for site in SITES:
        package(site,True)
        package(site,False)
