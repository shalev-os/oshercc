import {Component,type ReactNode} from "react";

type Props={children:ReactNode};
type State={failed:boolean};
export default class PortfolioErrorBoundary extends Component<Props,State>{
 state:State={failed:false};
 static getDerivedStateFromError():State{return {failed:true};}
 render(){
   if(!this.state.failed)return this.props.children;
   return <main className="so-site"><section className="so-wrap so-recovery" aria-labelledby="so-recovery-title">
     <p className="so-label">Portfolio recovery</p><h1 id="so-recovery-title">The interactive page could not load.</h1>
     <p>The résumé and public contact information remain available. Try reloading once when you are ready.</p>
     <div className="so-actions"><button type="button" className="so-button" onClick={()=>window.location.reload()}>Reload portfolio</button><a className="so-secondary" href="/cv/shalev-osher.pdf">English résumé</a><a className="so-secondary" href="/cv/shalev-osher-he.pdf">Hebrew résumé</a><a className="so-secondary" href="mailto:shalev@osher.cc">Email</a></div>
   </section></main>;
 }
}
