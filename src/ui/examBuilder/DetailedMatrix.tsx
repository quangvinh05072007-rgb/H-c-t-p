import { useState } from 'react';
import { get } from '../../api';
import { ErrorBox, useAsync, type Meta } from '../kit';

export type MatrixCell = { topic: string; type: 'mcq'|'tf'|'short'; level: 1|2|3; count: number };
type Coverage = MatrixCell & { available: number; fresh: number };
const types = [{id:'mcq',name:'Trắc nghiệm'},{id:'tf',name:'Đúng/Sai'},{id:'short',name:'Trả lời ngắn'}] as const;
const levels = [1,2,3] as const;
export function DetailedMatrix({meta,cells,strictFresh,onChange,onStrict,busy,onGenerate,duration,variants}:{
  meta:Meta; cells:MatrixCell[]; strictFresh:boolean; onChange:(v:MatrixCell[])=>void; onStrict:(v:boolean)=>void; busy:boolean; onGenerate:()=>void; duration:number; variants:number;
}) {
  const coverage = useAsync(() => get<{cells:Coverage[]}>('/api/exams/bank-coverage'), []);
  const [grade,setGrade] = useState('12');
  const [topic,setTopic] = useState('');
  const [type,setType] = useState<MatrixCell['type']>('mcq');
  const rows = [...new Map(cells.map(c=>[c.topic+':'+c.type,{topic:c.topic,type:c.type}])).values()];
  const [emptyRows,setEmptyRows] = useState<{topic:string;type:MatrixCell['type']}[]>([]);
  for (const row of emptyRows) if (!rows.some(r=>r.topic===row.topic&&r.type===row.type)) rows.push(row);
  const key=(c:{topic:string;type:string;level:number})=>c.topic+':'+c.type+':'+c.level;
  const available = new Map((coverage.data?.cells ?? []).map(c=>[key(c),strictFresh?c.fresh:c.available]));
  const shortage = cells.filter(c=>c.count>(available.get(key(c))??0));
  const totals = types.map(t=>cells.filter(c=>c.type===t.id).reduce((s,c)=>s+c.count,0));
  const total = totals.reduce((a,b)=>a+b,0);
  const valid=total>0 && totals.every((n,i)=>n<=[60,20,20][i]) && Number.isInteger(duration)&&duration>=5&&duration<=300&&Number.isInteger(variants)&&variants>=1&&variants<=12;
  function update(row:{topic:string;type:MatrixCell['type']},level:MatrixCell['level'],raw:string) {
    const count=Math.max(0,Math.min(100,Math.floor(Number(raw)||0)));
    setEmptyRows(old=>old.some(r=>r.topic===row.topic&&r.type===row.type)?old:[...old,row]);
    onChange([...cells.filter(c=>key(c)!==key({...row,level})),...(count?[{...row,level,count}]:[])]);
  }
  return <section className="stack" aria-label="Ma trận chi tiết">
    <p className="small muted">Ấn định số câu theo từng chuyên đề, dạng câu và mức độ. Số nhỏ bên dưới là số câu đã duyệt khả dụng.</p>
    <div className="row wrap"><select className="input" aria-label="Khối lớp ma trận" value={grade} onChange={e=>{setGrade(e.target.value);setTopic('');}}>{[10,11,12].map(g=><option key={g}>{g}</option>)}</select>
      <select className="input" aria-label="Chuyên đề ma trận" value={topic} onChange={e=>setTopic(e.target.value)}><option value="">Chọn chuyên đề</option>{meta.topics.filter(t=>String(t.grade)===grade).map(t=><option value={t.code} key={t.code}>{t.name}</option>)}</select>
      <select className="input" aria-label="Dạng câu ma trận" value={type} onChange={e=>setType(e.target.value as MatrixCell['type'])}>{types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>
      <button className="btn sm" disabled={!topic||rows.some(r=>r.topic===topic&&r.type===type)} onClick={()=>setEmptyRows(old=>[...old,{topic,type}])}>Thêm dòng</button></div>
    <label className="row small"><input type="checkbox" checked={strictFresh} onChange={e=>onStrict(e.target.checked)}/> Không dùng câu trong 5 đề gần nhất của tôi</label>
    {coverage.error && <ErrorBox error={coverage.error} onRetry={coverage.reload}/>}
    <div className="matrix-pro-scroll"><table className="matrix-pro-table"><thead><tr><th>Chuyên đề / dạng</th><th>NB</th><th>TH</th><th>VD</th><th></th></tr></thead><tbody>
      {rows.map(r=><tr key={r.topic+':'+r.type}><th>{meta.topics.find(t=>t.code===r.topic)?.name??r.topic}<small>{types.find(t=>t.id===r.type)?.name}</small></th>{levels.map(l=>{
        const k=key({...r,level:l}), n=cells.find(c=>key(c)===k)?.count??0, have=available.get(k)??0;
        return <td key={l}><input className="input sm" type="number" min={0} max={100} aria-label={r.topic+' '+r.type+' mức '+l} value={n} onChange={e=>update(r,l,e.target.value)}/><small className={n>have?'matrix-short':''}>{coverage.loading?'…':have+' có sẵn'}</small></td>;
      })}<td><button className="btn sm ghost" aria-label={'Xóa dòng '+r.topic+' '+r.type} onClick={()=>{setEmptyRows(old=>old.filter(x=>x.topic!==r.topic||x.type!==r.type));onChange(cells.filter(c=>c.topic!==r.topic||c.type!==r.type));}}>×</button></td></tr>)}
    </tbody></table></div>
    <div className="row wrap small"><b>{total} câu</b>{types.map((t,i)=><span key={t.id}>{t.name}: {totals[i]}</span>)}</div>
    {shortage.length>0&&!coverage.loading&&<p className="small matrix-short" role="status">Thiếu câu ở {shortage.length} ô. Giảm số lượng hoặc bổ sung ngân hàng.</p>}
    {!valid&&<p className="small muted">Ma trận cần ít nhất một câu, tối đa 60 TN / 20 ĐS / 20 TLN; 5–300 phút, 1–12 mã.</p>}
    <button className="btn primary" disabled={busy||!valid||coverage.loading||!!coverage.error||!!shortage.length} onClick={onGenerate}>Sinh đề đúng ma trận</button>
  </section>;
}
