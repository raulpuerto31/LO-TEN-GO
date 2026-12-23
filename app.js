import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const $ = (id) => document.getElementById(id);
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const chosen = new Map();
let numberRows = [];

const money = (v) => "$" + Number(v || 0).toFixed(2);
function msg(id, text, kind=""){ $(id).textContent=text; $(id).className="message "+kind; }

async function loadNumbers(){
  const {data,error}=await supabase.from("numbers").select("number,status,cap_usd,simulated_amount_usd").order("number");
  if(error){$("numbers").innerHTML='<p class="muted">No se pudieron cargar los números. Revisa la configuración y los permisos.</p>';msg("load-message",error.message,"error");return;}
  numberRows=data||[]; renderNumbers();
}
function renderNumbers(){
  const byNum=new Map(numberRows.map(r=>[String(r.number).padStart(2,"0"),r]));
  $("numbers").innerHTML=Array.from({length:100},(_,i)=>{
    const n=String(i).padStart(2,"0"),row=byNum.get(n);
    const unavailable=!row || String(row.status||"").toLowerCase()!=="available";
    const selected=chosen.has(n);
    return `<button type="button" class="num ${selected?"selected":""}" data-number="${n}" ${unavailable?"disabled":""} title="${row?`Acumulado ${money(row.simulated_amount_usd)} / tope ${money(row.cap_usd)}`:"Número sin configurar"}">${n}</button>`;
  }).join("");
  $("numbers").querySelectorAll(".num:not(:disabled)").forEach(b=>b.addEventListener("click",()=>toggleNumber(b.dataset.number)));
}
function toggleNumber(n){chosen.has(n)?chosen.delete(n):chosen.set(n,"");renderNumbers();renderSelection();}
function renderSelection(){
  if(!chosen.size){$("selection").className="selection-empty";$("selection").textContent="Selecciona números para comenzar.";$("total").textContent=money(0);$("confirm").disabled=true;return;}
  $("selection").className="";
  $("selection").innerHTML=[...chosen.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([n,a])=>`<div class="selection-row"><span class="selection-number">${n}</span><span class="muted">Cantidad USD</span><input aria-label="Cantidad para ${n}" type="number" min="0.01" step="0.01" value="${a}" placeholder="0.00" data-amount="${n}"><button type="button" class="remove" data-remove="${n}" aria-label="Quitar ${n}">×</button></div>`).join("");
  $("selection").querySelectorAll("[data-amount]").forEach(inp=>inp.addEventListener("input",()=>{chosen.set(inp.dataset.amount,inp.value);updateTotal();}));
  $("selection").querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{chosen.delete(b.dataset.remove);renderNumbers();renderSelection();}));
  updateTotal();
}
function updateTotal(){const total=[...chosen.values()].reduce((s,v)=>s+(Number(v)||0),0);$("total").textContent=money(total);$("confirm").disabled=!(chosen.size&&[...chosen.values()].every(v=>Number(v)>0&&Number.isFinite(Number(v))));}

$("confirm").addEventListener("click",async()=>{
  const items=[...chosen.entries()].map(([number,amount])=>({number,amount:Number(amount)}));
  $("confirm").disabled=true;msg("client-message","Comprobando topes y registrando la demostración…");
  const {data,error}=await supabase.rpc("confirm_selection",{p_items:items});
  if(error){msg("client-message",error.message,"error");$("confirm").disabled=false;return;}
  chosen.clear();renderNumbers();renderSelection();msg("client-message",`Confirmación ficticia registrada. Total: ${money(data?.total_usd ?? data?.total)}.`,"success");await loadNumbers();
});

$("admin-toggle").addEventListener("click",()=>$("admin").classList.toggle("hidden"));
$("login").addEventListener("click",async()=>{
  msg("admin-message","Iniciando sesión…");
  const {error}=await supabase.auth.signInWithPassword({email:$("email").value,password:$("password").value});
  if(error){msg("admin-message",error.message,"error");return;}
  await loadAdmin();
});
$("logout").addEventListener("click",async()=>{await supabase.auth.signOut();$("admin-content").classList.add("hidden");$("login-box").classList.remove("hidden");$("logout").classList.add("hidden");});
async function loadAdmin(){
  const {data:{user}}=await supabase.auth.getUser();if(!user)return;
  const {data:admin,error:adminError}=await supabase.from("admin_users").select("user_id").eq("user_id",user.id).maybeSingle();
  if(adminError||!admin){msg("admin-message","Este usuario no está autorizado como administrador.","error");await supabase.auth.signOut();return;}
  $("login-box").classList.add("hidden");$("admin-content").classList.remove("hidden");$("logout").classList.remove("hidden");
  await Promise.all([loadAdminNumbers(),loadAdminRecords()]);
}
async function loadAdminNumbers(){
  const {data,error}=await supabase.from("numbers").select("number,status,cap_usd,simulated_amount_usd").order("number");
  if(error){$("admin-numbers").innerHTML=`<tr><td colspan="5">${error.message}</td></tr>`;return;}
  $("admin-numbers").innerHTML=(data||[]).map(r=>`<tr><td><strong>${r.number}</strong></td><td><select data-status="${r.number}"><option value="available" ${String(r.status).toLowerCase()==="available"?"selected":""}>Disponible</option><option value="unavailable" ${String(r.status).toLowerCase()!=="available"?"selected":""}>Deshabilitado</option></select></td><td>${money(r.simulated_amount_usd)}</td><td><input class="admin-table-input" type="number" min="0" step=".01" value="${r.cap_usd}" data-cap="${r.number}"></td><td><button class="button save-number" type="button" data-save="${r.number}">Guardar</button></td></tr>`).join("");
  $("admin-numbers").querySelectorAll("[data-save]").forEach(b=>b.addEventListener("click",saveNumber));
}
async function saveNumber(e){
  const n=e.currentTarget.dataset.save,cap=Number($(`[data-cap="${n}"]`).value),status=$(`[data-status="${n}"]`).value;
  if(!Number.isFinite(cap)||cap<0){alert("Escribe un tope válido.");return;}
  const {error}=await supabase.from("numbers").update({cap_usd:cap,status}).eq("number",n);
  if(error){alert("No se pudo guardar: "+error.message);return;}
  alert(`Número ${n} actualizado.`);await loadAdminNumbers();await loadNumbers();
}
async function loadAdminRecords(){
  const [a,c,i]=await Promise.all([
    supabase.from("admin_alerts").select("id,created_at,number,cap_usd,simulated_amount_usd,message,read").order("created_at",{ascending:false}).limit(50),
    supabase.from("confirmations").select("id,created_at,total_usd").order("created_at",{ascending:false}).limit(50),
    supabase.from("confirmation_items").select("confirmation_id,number,amount")
  ]);
  $("alerts").innerHTML=a.error?`No se pudieron cargar alertas: ${a.error.message}`:((a.data||[]).map(x=>`<div class="record"><strong>${x.number}</strong> · ${x.message}<small>Acumulado ${money(x.simulated_amount_usd)} / tope ${money(x.cap_usd)} · ${new Date(x.created_at).toLocaleString()} · ${x.read?"Leída":"Pendiente"}</small>${x.read?"":`<button class="button mark-read" type="button" data-alert="${x.id}">Marcar leída</button>`}</div>`).join("")||"Sin alertas.");
  $("alerts").querySelectorAll(".mark-read").forEach(b=>b.addEventListener("click",async()=>{const {error}=await supabase.from("admin_alerts").update({read:true}).eq("id",b.dataset.alert);if(error)alert(error.message);else loadAdminRecords();}));
  const items=i.data||[];
  $("history").innerHTML=c.error?`No se pudo cargar historial: ${c.error.message}`:((c.data||[]).map(x=>`<div class="record"><strong>${money(x.total_usd)}</strong><small>${new Date(x.created_at).toLocaleString()} · ${items.filter(d=>d.confirmation_id===x.id).map(d=>`${d.number}: ${money(d.amount)}`).join(" · ")}</small></div>`).join("")||"Todavía no hay confirmaciones.");
}
supabase.auth.getSession().then(({data})=>{if(data.session)loadAdmin();});
loadNumbers();renderSelection();
