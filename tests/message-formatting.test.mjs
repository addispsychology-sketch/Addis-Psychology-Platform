import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
const require=createRequire(import.meta.url);
const output=ts.transpileModule(readFileSync(new URL('../components/MessageFormatting.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const loaded={exports:{}};new Function('require','module','exports',output)(require,loaded,loaded.exports);
test('message styles render as safe text while literal markers and newlines are preserved',()=>{
 const render=text=>renderToStaticMarkup(loaded.exports.MessageText({text}));
 assert.equal(render('**hello** and *world*'),'<strong>hello</strong> and <em>world</em>');
 assert.equal(render('~~old~~'),'<s>old</s>');
 assert.equal(render('*'),'*');assert.equal(render('**'),'**');
 assert.equal(render('a\nb'),'a\nb');
 const unsafe=render('**<img src=x onerror=alert(1)>**');
 assert.ok(unsafe.includes('&lt;img'));assert.ok(!unsafe.includes('<img'));
});
