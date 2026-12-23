import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const $ = (id) => document.getElementById(id);
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const chosen = new Map();
let numberRows = [];

function money(v){ return "$" + Number(v || 0).toFixed(2); }
function msg(id, text, kind=""){ $(id).textContent=text; $(id).className="message "+kind; }

async function loadNumbers(){
  const {data,error}=await supabase.from("numbers").select("number,status,cap_usd,simulated_amount_usd").order("number");
  if(error){ $("numbers").innerHTML='<p class="muted">No se pudieron cargar los números. Revisa la conexión y los permisos de lectura.</p>'; console.error(error); return; }
  numberRows=data||[];
  renderNumbers();
}
function renderNumbers(){
  const byNum=new Map(numberRows.map(r=>[String(r.number),r]));
  $("numbers").innerHTML=Array.from({length:100},(_,i)=>{
    const n=String(i).padStart(2,"0"), row=byNum.get(n);
    const unavailable=row && String(row.status).toLowerCase()!=="available";
    const selected=chosen.has(n);
  return `<button types="button" class="num ${selected?"selected":""} ${unavailable?"unavailable":""}" data-number="${n}" ${unavailable?"disabled":""} title="${row?`Acumulado hipotético ${money(row.simulated_amount_usd)} / tope ${money(row.cap_usd)}`:"Número no configurado"}">${n}</button>`;
  }).join("");
  $("numbers").querySelectorAll(".num:not(:disabled)").forEach(b=>b.addEventListener("click",()=>toggleNumber(b.dataset.number)));
}
function toggleNumber(n){
  if(chosen.has(n)) chosen.delete(n); else chosen.set(n,"");
  renderNumbers(); renderSelection();
}
function renderSelection(){
  if(!chosen.size){$("selection").className="selection-empty";$("selection").textContent="Selecciona números para comenzar.";$("total").textContent=money(0);$("confirm").disabled=true;return;}
  $("selection").className="";
  $("selection").innerHTML=[...chosen.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([n,a])=>`
    <div class="selection-row"><span class="selection-number">${n}</span><span class="muted">Cantidad hipotética</span>
    <input aria-label="Cantidad para ${n}" type="number" min="0.01" step="0.01" value="${a}" placeholder="0.00" data-amount="${n}">
    <button class="remove" data-remove="${n}" aria-label="Quitar ${n}">×</button></div>`).join("");
  $("selection").querySelectorAll("[data-amount]").forEach(inp=>inp.addEventListener("input",()=>{chosen.set(inp.dataset.amount,inp.value);updateTotal();}));
  $("selection").querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{chosen.delete(b.dataset.remove);renderNumbers();renderSelection();}));
  updateTotal();
}
function updateTotal(){
  const total=[...chosen.values()].reduce((s,v)=>s+(Number(v)||0),0);
  $("total").textContent=money(total);
  $("confirm").disabled=!(chosen.size>0 && [...chosen.values()].every(v=>Number(v)>0 && Number.isFinite(Number(v))));
}
$("confirm").addEventListener("click",async()=>{
  const items=[...chosen.entries()].map(([number,amount])=>({number,amount:Number(amount)}));
  $("confirm").disabled=true; msg("client-message","Procesando confirmación ficticia…");
  const {data,error}=await supabase.rpc("confirm_selection",{p_items:items});
  if(error){msg("client-message",error.message,"error");$("confirm").disabled=false;return;}
  chosen.clear(); renderNumbers();renderSelection();
  msg("client-message",`Confirmación ficticia registrada. Total: ${money(data.total)}.`,"success");
  await loadNumbers();
});
$("admin-toggle").addEventListener("click",()=>$("admin").classList.toggle("hidden"));
$("login").addEventListener("click",async()=>{
  const {error}=await supabase.auth.signInWithPassword({email:$("email").value,password:$("password").value});
  if(error){msg("admin-message",error.message,"error");return;}
  await loadAdmin();
});
$("logout").addEventListener("click",async()=>{await supabase.auth.signOut();$("admin-content").classList.add("hidden");$("login-box").classList.remove("hidden");$("logout").classList.add("hidden");});
async function loadAdmin(){
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)return;
  $("login-box").classList.add("hidden");$("admin-content").classList.remove("hidden");$("logout").classList.remove("hidden");
  const [a,c]=await Promise.all([
    supabase.from("admin_alerts").select("id,created_at,number,cap_usd,simulated_amount_usd,message,read").order("created_at",{ascending:false}).limit(50),
    supabase.from("confirmations").select("id,created_at,total_usd,details").order("created_at",{ascending:false}).limit(50)
  ]);
  $("alerts").innerHTML=a.error?`No se pudieron cargar alertas: ${a.error.message}`:(a.data?.length?a.data.map(x=>`<div class="alert-item"><strong>${x.number}</strong> · ${x.message}<br><small>Acumulado ${money(x.simulated_amount_usd)} / tope ${money(x.cap_usd)} · ${new Date(x.created_at).toLocaleString()}</small></div>`).join(""):"No hay alertas todavía.");
  $("history").innerHTML=c.error?`No se pudo cargar historial: ${c.error.message}`:(c.data?.length?c.data.map(x=>`<div class="history-item"><strong>${money(x.total_usd)}</strong> · ${new Date(x.created_at).toLocaleString()}<br><small>${(x.details||[]).map(d=>`${d.number}: ${money(d.amount)}`).join(" · ")}</small></div>`).join(""):"Todavía no hay confirmaciones.");
}
supabase.auth.getSession().then(({data})=>{if(data.session)loadAdmin();});
loadNumbers();renderSelection();
