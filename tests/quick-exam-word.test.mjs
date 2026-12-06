import {test} from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {readDocx} from '../shared/docx.mjs';
import {parseExamText} from '../shared/parse.mjs';
const wrap=s=>`<w:document><w:body>${s}</w:body></w:document>`;
const para=s=>`<w:p><w:r><w:t>${s}</w:t></w:r></w:p>`;
const num=(s,id)=>`<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr></w:pPr><w:r><w:t>${s}</w:t></w:r></w:p>`;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
test('Three-part Word-style paper with Unicode headings and dotted true/false statements yields 22 questions and 16 statements',()=>{
 const text=['PHẦN Ⅰ. Nhiều lựa chọn',...Array.from({length:12},(_,i)=>`Câu ${i+1}. Tính ${i+1}+1\nA. 1\nB. 2\nC. 3\nD. 4\nĐáp án: B`),'PHẦN Ⅱ. Đúng sai',...Array.from({length:4},(_,i)=>`Câu ${i+1}. Cho hàm số\na. Mệnh đề một\nb. Mệnh đề hai\nc. Mệnh đề ba\nd. Mệnh đề bốn\nĐáp án: Đúng Sai Đúng Sai`),'PHẦN Ⅲ. Trả lời ngắn',...Array.from({length:6},(_,i)=>`Câu ${i+1}. Tính giá trị\nĐáp án: -2,5`)].join('\n');
 const qs=parseExamText(text).questions;
 assert.equal(qs.length,22); assert.deepEqual(['mcq','tf','short'].map(t=>qs.filter(q=>q.type===t).length),[12,4,6]); assert.equal(qs.filter(q=>q.type==='tf').flatMap(q=>q.options).filter(Boolean).length,16);assert.deepEqual(qs[12].answer,[true,false,true,false]);assert.equal(qs[21].answer,'-2,5');
 assert.deepEqual(qs.filter(q=>q.type==='tf').map(q=>q.num),[1,2,3,4]);
});
test('Word automatic A-D and a-d labels recover without replacing visible labels or inventing missing fifth option',async()=>{
 const z=new JSZip();z.file('word/document.xml',wrap(para('PHẦN I')+para('Câu 1. Chọn đúng')+['1','2','3','4'].map(s=>num(s,1)).join('')+para('Đáp án: B')+para('PHẦN II')+para('Câu 1. Xét các mệnh đề')+['Mệnh đề một','Mệnh đề hai','Mệnh đề ba','Mệnh đề bốn'].map(s=>num(s,2)).join('')+para('Đáp án: Đ S Đ S')));
 z.file('word/numbering.xml','<w:numbering><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="upperLetter"/><w:lvlText w:val="(%1)"/></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num></w:numbering>');
 const doc=await readDocx(await z.generateAsync({type:'nodebuffer'}));const qs=parseExamText(doc.text).questions;
 assert.equal(doc.stats.restoredChoiceLabels,8);assert.deepEqual(qs.map(q=>q.type),['mcq','tf']);assert.deepEqual(qs[0].options,['1','2','3','4']);assert.equal(qs[0].answer,1);assert.deepEqual(qs[1].answer,[true,false,true,false]);
});
test('MathType AlternateContent selects available fallback when Choice points to missing media',async()=>{
 const z=new JSZip();z.file('word/document.xml',wrap('<w:p><mc:AlternateContent><mc:Choice><w:object><a:blip r:embed="missing"/><o:OLEObject ProgID="Equation.DSMT4"/></w:object></mc:Choice><mc:Fallback><w:pict><v:shape><v:imagedata r:id="safe"/></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:p>'));
 z.file('word/_rels/document.xml.rels','<Relationships><Relationship Id="missing" Target="media/missing.wmf"/><Relationship Id="safe" Target="media/preview.png"/></Relationships>');z.file('word/media/preview.png',png);
 const doc=await readDocx(await z.generateAsync({type:'nodebuffer'}),{preservePreviews:true});assert.equal(doc.stats.preservedEquations,1);assert.equal(doc.stats.skippedImages,0);assert.match(doc.text,/\[\[img:img1\]\]/);assert.deepEqual(Buffer.from(doc.images[0].data),png);
});

test('Word Symbol retains supported glyphs and flags unknown glyphs without merging adjacent equations', async () => {
  const zip = new JSZip();
  zip.file('word/document.xml', wrap(
    '<w:p><m:oMath><m:r><m:t>x</m:t></m:r></m:oMath><m:oMath><m:r><m:t>y</m:t></m:r></m:oMath>' +
    '<w:r><w:sym w:font="Symbol" w:char="F0B1"/><w:sym w:font="Symbol" w:char="F081"/></w:r></w:p>',
  ));
  const { text } = await readDocx(await zip.generateAsync({ type: 'nodebuffer' }));
  assert.match(text, /\$x\$\s+\$y\$/);
  assert.ok(text.includes('±'));
  assert.ok(text.includes('\uFFFD'));
});
