import { ArrowUpRight } from 'lucide-react';
export function AtlasPageKicker({text}:{text:string}) {
 return <div className="atlas-kicker"><span className="atlas-kicker-dot"/>{text}</div>;
}
export type FilterItem={key:string;label:string;count:number;hint:string};
export function AtlasFilterBoard({items,label,active,onSelect}:{items:FilterItem[];label:string;active:string;onSelect:(key:string)=>void}){
 return <div className="atlas-filter-board" role="group" aria-label={label}>{items.map(item=>
  <button key={item.key} type="button" aria-pressed={active===item.key} className="atlas-filter-cell" onClick={()=>onSelect(item.key)}>
    <span className="atlas-filter-name">{item.label}</span><strong className="mono-num">{item.count}</strong><small>{item.hint}</small>
  </button>)}</div>;
}
export function AtlasWorkflowRail({steps,label}:{steps:{label:string;description:string;href:string;current?:boolean}[];label:string}){
 return <nav className="atlas-workflow-rail" aria-label={label}>{steps.map((s,i)=><a key={s.href} href={'#'+s.href} aria-current={s.current?'page':undefined}><span className="atlas-workflow-number">{String(i+1).padStart(2,'0')}</span><div><strong>{s.label}</strong><small>{s.description}</small></div><ArrowUpRight size={14} aria-hidden="true"/></a>)}</nav>;
}
