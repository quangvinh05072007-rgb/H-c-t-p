import { useState } from 'react';
import { ArrowRight, BookOpen, FlaskConical } from 'lucide-react';
import { InteractiveMathLab } from '../../ui/selfstudy/InteractiveMathLab';
import { AtlasPageKicker } from '../../ui/AtlasWorkflows';

const EXPERIMENTS=[
 {code:'T12.KHAOSAT',grade:12,title:'Khảo sát hàm số',symbol:'ƒ(x)',question:'Khi thay đổi hệ số, số cực trị và tiệm cận thay đổi như thế nào?',observe:'Thay từng hệ số, quan sát đồ thị và bảng biến thiên, rồi giải thích điều kiện xuất hiện cực trị.'},
 {code:'T12.NGUYENHAM',grade:12,title:'Tích phân & diện tích',symbol:'∫',question:'Khi chia nhỏ khoảng tích phân, tổng diện tích hình chữ nhật tiến gần giá trị nào?',observe:'Tăng số đoạn chia và so sánh các tổng xấp xỉ với tích phân.'},
 {code:'T11.DAOHAM',grade:11,title:'Đạo hàm & cực trị',symbol:"ƒ′(x)",question:'Dấu của đạo hàm liên hệ với sự tăng giảm của hàm số ra sao?',observe:'Thay đổi hệ số và đối chiếu các khoảng biến thiên với vị trí cực trị.'},
 {code:'T11.LUONGGIAC',grade:11,title:'Vòng tròn lượng giác',symbol:'sin θ',question:'Tọa độ điểm trên đường tròn thay đổi như thế nào khi góc quay thay đổi?',observe:'Kéo góc quay qua từng góc phần tư, nhận xét dấu và giá trị sin, cos.'},
 {code:'T10.HAMBAC2',grade:10,title:'Hàm số bậc hai',symbol:'x²',question:'Hệ số của hàm số ảnh hưởng thế nào đến chiều mở và vị trí đỉnh của parabol?',observe:'Giữ hệ số bậc ba bằng 0, thay đổi các hệ số còn lại để khảo sát parabol.'}
];
export function MathLabStudio(){
 const [code,setCode]=useState(EXPERIMENTS[0].code);
 const [predictions,setPredictions]=useState<Record<string,string>>({});
 const [observations,setObservations]=useState<Record<string,string>>({});
 const e=EXPERIMENTS.find(x=>x.code===code)??EXPERIMENTS[0];
 return <div className="su-page atlas-domain atlas-lab-studio">
  <header className="nx-header"><div className="nx-header-main"><AtlasPageKicker text="MATHEMATICS / PHÒNG THÍ NGHIỆM"/><h1>Math Lab</h1><p className="nx-header-sub">Dự đoán, kiểm chứng bằng mô phỏng và giải thích bằng toán học.</p></div><FlaskConical size={30} aria-hidden="true"/></header>
  <div className="atlas-lab-layout">
    <aside className="atlas-lab-catalog" aria-label="Chọn thí nghiệm"><h2>Thí nghiệm</h2>{EXPERIMENTS.map(x=><button key={x.code} type="button" aria-pressed={code===x.code} onClick={()=>setCode(x.code)}><span className="atlas-lab-symbol" aria-hidden="true">{x.symbol}</span><span><strong>{x.title}</strong><small>Lớp {x.grade}</small></span></button>)}</aside>
    <div className="atlas-lab-main">
      <section className="atlas-lab-challenge"><AtlasPageKicker text="01 / DỰ ĐOÁN"/><h2>{e.question}</h2><label htmlFor="atlas-prediction">Dự đoán của em</label><textarea id="atlas-prediction" rows={2} value={predictions[code]??''} onChange={ev=>setPredictions(p=>({...p,[code]:ev.target.value}))} placeholder="Em dự đoán rằng…"/></section>
      <section className="atlas-lab-experiment"><AtlasPageKicker text="02 / KIỂM CHỨNG"/><p>{e.observe}</p><InteractiveMathLab key={code} topicCode={code}/></section>
      <section className="atlas-lab-challenge"><AtlasPageKicker text="03 / GIẢI THÍCH"/><label htmlFor="atlas-observation">Kết luận sau thí nghiệm</label><textarea id="atlas-observation" rows={3} value={observations[code]??''} onChange={ev=>setObservations(p=>({...p,[code]:ev.target.value}))} placeholder="Kết quả quan sát và giải thích…"/><p className="tiny muted">Ghi chú tạm trong phiên này; chưa gửi giáo viên hoặc lưu kết quả đánh giá.</p><div className="atlas-lab-footer"><a className="btn" href={'#/tu-hoc?chuyen-de='+encodeURIComponent(code)}><BookOpen size={15}/> Mở bài học</a><a className="btn primary" href={'#/luyen-vo-han?topic='+encodeURIComponent(code)}>Luyện chuyên đề <ArrowRight size={15}/></a></div></section>
    </div>
  </div>
 </div>;
}
