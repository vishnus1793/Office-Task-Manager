import {useEffect,useState} from 'react';
import api from '../../api/axios';
import {useAuth} from '../../contexts/AuthContext';
import './auth-refresh.css';
export default function AuthPage(){
 const {completeLogin}=useAuth();const [session,setSession]=useState(null),[error,setError]=useState(''),[generation,setGeneration]=useState(0);
 useEffect(()=>{let alive=true;let timer;let deadline;const start=async()=>{try{const {data}=await api.post('/auth/qr/start');if(!alive)return;setSession(data);deadline=Date.now()+data.expiresIn*1000;const poll=async()=>{if(!alive)return;if(Date.now()>deadline){setSession(null);setError('QR expired. Generate a new code.');return;}try{const {data:r}=await api.post('/auth/qr/poll',{poll:data.poll});if(!alive)return;if(r.token){completeLogin(r);return;}timer=setTimeout(poll,2000);}catch(e){if(alive)setError('Connection lost. Generate a new code.');}};timer=setTimeout(poll,2000);}catch(e){if(alive)setError('Unable to generate QR.');}};start();return()=>{alive=false;clearTimeout(timer);};},[generation,completeLogin]);
 return <main style={{minHeight:'100vh',display:'grid',placeItems:'center',padding:24}}><section className="card" style={{maxWidth:420,width:'100%',padding:36,textAlign:'center'}}><h1>TaskFlow</h1><p>Collaborative workspace</p><h2>Scan to sign in</h2>{session&&<img src={session.qr} alt="Scan login QR" style={{width:240,maxWidth:'100%',margin:'24px auto',display:'block'}}/>}<p>Open your phone camera on your enrolled device and scan the code.</p><p role="status">{error||'Waiting for authentication…'}</p><button className="btn-secondary" onClick={()=>{setError('');setSession(null);setGeneration(x=>x+1);}}>Generate new QR</button></section></main>;
}
