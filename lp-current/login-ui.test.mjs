import {test} from 'node:test';
import assert from 'node:assert/strict';
import {login} from './center/ui.mjs';

for(const lang of ['zh','en'])for(const accountType of ['customer','internal']){
  test('LP login has two credential fields in '+lang+' for '+accountType,()=>{
    const html=login({csrf:'local',client:'lp-portal',lang,accountType},'无法登录，请核对登录身份、账号和密码。')
    assert.doesNotMatch(html,/客户码|用户码|customerCode|customer code|user code/i)
    assert.match(html,new RegExp('value="'+accountType+'" checked'))
    assert.equal((html.match(/type="password"/g)||[]).length,1)
    assert.equal((html.match(/name="username"/g)||[]).length,1)
  })
}
