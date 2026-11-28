import { ArrowUpRight } from 'lucide-react';

export function AtlasSectionTitle({index,title,description}: {index:string;title:string;description:string}) {
  return <div className="atlas-section-title"><span className="atlas-section-index">{index}</span><div><h2>{title}</h2><p>{description}</p></div><span className="atlas-section-rule" aria-hidden="true"/></div>;
}

export function AtlasMetric({title,current,total,detail,href,linkText}: {title:string;current:number;total:number;detail:string;href:string;linkText:string}) {
  const valid = Number.isFinite(total) && total > 0 && Number.isFinite(current);
  const ratio = valid ? Math.round(Math.max(0,current)/total*100) : null;
  const visual = Math.min(100,ratio ?? 0);
  return <section className="atlas-metric" data-testid="atlas-metric" aria-label={title}>
    <div className="atlas-metric-head"><h2>{title}</h2><span className="atlas-metric-mark" aria-hidden="true">↗</span></div>
    <div className="atlas-metric-body"><div className="atlas-ring" role="img" aria-label={ratio === null ? 'Chưa có dữ liệu tỷ lệ' : ratio+' phần trăm'}><svg viewBox="0 0 112 112" aria-hidden="true">
      <circle cx="56" cy="56" r="47" className="atlas-ring-track" fill="none" strokeWidth="8"/>
      <circle cx="56" cy="56" r="47" className="atlas-ring-value" fill="none" strokeWidth="8" pathLength="100" strokeDasharray={visual+' 100'} strokeLinecap={visual>0?'round':'butt'} transform="rotate(-90 56 56)"/>
      {Array.from({length:12},(_,i)=><path key={i} d="M56 17v4" transform={'rotate('+i*30+' 56 56)'} className="atlas-ring-tick"/>)}
    </svg><strong className="mono-num">{ratio===null?'—':ratio+'%'}</strong></div><div className="atlas-metric-copy"><strong className="mono-num">{Number.isFinite(current)?current:'—'}<small> / {Number.isFinite(total)?total:'—'}</small></strong><p>{detail}</p>{ratio===null&&<small>Chưa có mục tiêu hoặc bài đang mở</small>}</div></div>
    <a href={'#'+href} className="atlas-panel-link">{linkText}<ArrowUpRight size={15} aria-hidden="true"/></a>
  </section>;
}
