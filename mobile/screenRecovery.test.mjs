import {test} from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
test('screen errors send no private data and retry remounts the screen',()=>{
 const js=ts.transpile(readFileSync('ScreenRecovery.tsx','utf8'),{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022});
 const events=[],exports={};
 const element=(_,props)=>props;
 const modules={'react/jsx-runtime':{jsx:element,jsxs:element},react:{Component:class{setState(v){this.state=v;}}},'react-native':{},'./Language':{localized:k=>k},'./client':{request:async(...args)=>events.push(args)}};
 Function('exports','require',js)(exports,key=>modules[key]);
 const instance=new exports.ScreenRecovery();
 instance.props={children:'trip'};
 instance.state=exports.ScreenRecovery.getDerivedStateFromError();
 instance.componentDidCatch(Error('private'));
 assert.deepEqual(events,[['screen-error',{}]]);
 instance.render().children[1].onPress();
 assert.equal(instance.render(),'trip');
});
