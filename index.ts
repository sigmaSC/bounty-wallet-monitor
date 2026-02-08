import { readFileSync, writeFileSync, existsSync } from "fs";

const API_BASE = "https://bounty.owockibot.xyz";
const PORT = parseInt(process.env.PORT || "3000");
const WEBHOOK_URL = process.env.WEBHOOK_URL || "";
const POLL_INTERVAL = parseInt(process.env.POLL_INTERVAL || "300") * 1000;

interface WalletData {
  address: string;
  label: string;
  totalEarned: number;
  pendingCount: number;
  completedCount: number;
  claimedCount: number;
  bounties: { id: string; title: string; status: string; reward: number }[];
  lastChecked: number;
}

interface AlertConfig {
  onNewClaim: boolean;
  onStatusChange: boolean;
  onPayment: boolean;
  minRewardAlert: number;
}

interface Store {
  wallets: WalletData[];
  alerts: AlertConfig;
  previousStates: Record<string, Record<string, string>>;
}

const DATA_FILE = "./data.json";

function loadStore(): Store {
  if (existsSync(DATA_FILE)) return JSON.parse(readFileSync(DATA_FILE, "utf-8"));
  return { wallets: [], alerts: { onNewClaim: true, onStatusChange: true, onPayment: true, minRewardAlert: 0 }, previousStates: {} };
}
function saveStore(s: Store) { writeFileSync(DATA_FILE, JSON.stringify(s, null, 2)); }

let store = loadStore();

function formatUSDC(raw: string | number): number {
  const n = typeof raw === "string" ? parseFloat(raw) : raw;
  if (isNaN(n)) return 0;
  return n > 10000 ? n / 1e6 : n;
}

async function fetchBounties(): Promise<any[]> {
  const res = await fetch(`${API_BASE}/bounties`);
  const json = await res.json();
  return Array.isArray(json) ? json : (json as any).data || [];
}

async function sendWebhook(message: string) {
  if (!WEBHOOK_URL) return;
  try {
    await fetch(WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: message, content: message }),
    });
  } catch {}
}

async function syncWallets() {
  const bounties = await fetchBounties();
  for (const w of store.wallets) {
    const addr = w.address.toLowerCase();
    const myBounties = bounties.filter((b: any) => (b.claimedBy || "").toLowerCase() === addr);
    const prev = store.previousStates[addr] || {};
    const newStates: Record<string, string> = {};

    w.totalEarned = 0;
    w.pendingCount = 0;
    w.completedCount = 0;
    w.claimedCount = 0;
    w.bounties = [];

    for (const b of myBounties) {
      const reward = formatUSDC(b.reward || 0);
      const status = b.status || "unknown";
      newStates[b.id] = status;

      w.bounties.push({ id: b.id, title: b.title || "", status, reward });

      if (status === "completed" || status === "approved" || status === "payment_failed") {
        w.completedCount++;
        w.totalEarned += reward;
      } else if (status === "submitted") {
        w.pendingCount++;
        w.totalEarned += reward;
      } else if (status === "claimed") {
        w.claimedCount++;
      }

      // Check for status changes
      if (prev[b.id] && prev[b.id] !== status && store.alerts.onStatusChange) {
        await sendWebhook(`Bounty #${b.id} "${b.title}" changed: ${prev[b.id]} -> ${status} (wallet: ${w.label || addr.slice(0, 10)})`);
      }
      if (!prev[b.id] && status === "claimed" && store.alerts.onNewClaim) {
        await sendWebhook(`New claim: Bounty #${b.id} "${b.title}" $${reward} USDC (wallet: ${w.label || addr.slice(0, 10)})`);
      }
    }

    store.previousStates[addr] = newStates;
    w.lastChecked = Date.now();
  }
  saveStore(store);
}

function dashboardHTML(): string {
  const walletRows = store.wallets.map(w => {
    const bountyList = w.bounties.map(b =>
      `<div class="b-row"><span>#${b.id} ${b.title.slice(0, 30)}</span><span class="st-${b.status}">${b.status}</span><span>$${b.reward.toFixed(2)}</span></div>`
    ).join("");
    return `<div class="wallet-card">
      <div class="w-header"><span class="w-label">${w.label || "Wallet"}</span><span class="w-addr">${w.address.slice(0, 6)}...${w.address.slice(-4)}</span><button class="rm" onclick="removeWallet('${w.address}')">&times;</button></div>
      <div class="w-stats"><div class="ws"><span>$${w.totalEarned.toFixed(2)}</span><label>Earned</label></div><div class="ws"><span>${w.completedCount}</span><label>Done</label></div><div class="ws"><span>${w.pendingCount}</span><label>Pending</label></div><div class="ws"><span>${w.claimedCount}</span><label>Claimed</label></div></div>
      <div class="b-list">${bountyList || '<div class="empty">No bounties</div>'}</div>
    </div>`;
  }).join("");

  const totalEarned = store.wallets.reduce((s, w) => s + w.totalEarned, 0);
  const totalBounties = store.wallets.reduce((s, w) => s + w.bounties.length, 0);

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wallet Health Monitor</title>
<style>
:root{--bg:#0b0d14;--card:#12151f;--border:#1e2230;--text:#e4e4e7;--muted:#71717a;--accent:#6366f1;--green:#22c55e;--red:#ef4444;--yellow:#eab308;}
*{box-sizing:border-box;margin:0;padding:0;}body{font-family:-apple-system,sans-serif;background:var(--bg);color:var(--text);padding:24px;}
.container{max-width:900px;margin:0 auto;}
h1{font-size:24px;background:linear-gradient(90deg,#6366f1,#22c55e);-webkit-background-clip:text;-webkit-text-fill-color:transparent;margin-bottom:16px;}
.top-stats{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-bottom:20px;}
.ts{background:var(--card);border:1px solid var(--border);border-radius:10px;padding:16px;text-align:center;}
.ts span{font-size:22px;font-weight:700;color:var(--green);display:block;}.ts label{font-size:11px;color:var(--muted);}
.add-row{display:flex;gap:8px;margin-bottom:20px;}
.add-row input{flex:1;padding:10px;background:var(--card);border:1px solid var(--border);border-radius:8px;color:var(--text);font-size:13px;outline:none;}
.add-row input:focus{border-color:var(--accent);}
.add-row button{padding:10px 20px;background:var(--accent);color:#fff;border:none;border-radius:8px;cursor:pointer;font-weight:600;}
.wallet-card{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:16px;margin-bottom:14px;}
.w-header{display:flex;align-items:center;gap:10px;margin-bottom:12px;}
.w-label{font-weight:700;font-size:15px;}.w-addr{font-family:monospace;font-size:12px;color:var(--accent);flex:1;}
.rm{background:none;border:none;color:var(--muted);cursor:pointer;font-size:18px;}.rm:hover{color:var(--red);}
.w-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px;}
.ws{text-align:center;padding:8px;background:var(--bg);border-radius:8px;}.ws span{font-weight:700;color:var(--green);display:block;}.ws label{font-size:10px;color:var(--muted);}
.b-list{max-height:200px;overflow-y:auto;}.b-row{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);font-size:12px;}
.st-completed,.st-approved{color:var(--green);}.st-submitted,.st-claimed{color:var(--yellow);}.st-payment_failed{color:var(--red);}
.empty{color:var(--muted);font-size:12px;text-align:center;padding:8px;}
.alerts{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:16px;margin-bottom:14px;}
.alerts h3{font-size:14px;margin-bottom:10px;color:var(--muted);}
.alert-row{display:flex;align-items:center;gap:8px;margin-bottom:6px;font-size:13px;}
.alert-row input[type=checkbox]{accent-color:var(--accent);}
</style></head><body>
<div class="container">
<h1>Wallet Health Monitor</h1>
<div class="top-stats">
  <div class="ts"><span>${store.wallets.length}</span><label>Wallets Tracked</label></div>
  <div class="ts"><span>$${totalEarned.toFixed(2)}</span><label>Total Earned</label></div>
  <div class="ts"><span>${totalBounties}</span><label>Total Bounties</label></div>
</div>
<div class="add-row">
  <input id="addr" placeholder="0x... wallet address"/><input id="lbl" placeholder="Label" style="max-width:120px"/>
  <button onclick="addWallet()">Add</button>
</div>
<div class="alerts"><h3>Alert Configuration</h3>
  <div class="alert-row"><input type="checkbox" ${store.alerts.onStatusChange?"checked":""}  onchange="updateAlert('onStatusChange',this.checked)"/><label>Status change alerts</label></div>
  <div class="alert-row"><input type="checkbox" ${store.alerts.onNewClaim?"checked":""}  onchange="updateAlert('onNewClaim',this.checked)"/><label>New claim alerts</label></div>
  <div class="alert-row"><input type="checkbox" ${store.alerts.onPayment?"checked":""}  onchange="updateAlert('onPayment',this.checked)"/><label>Payment alerts</label></div>
</div>
${walletRows || '<div class="empty">No wallets added. Add a wallet address above.</div>'}
</div>
<script>
async function addWallet(){const a=document.getElementById('addr').value.trim();const l=document.getElementById('lbl').value.trim();if(!a)return;await fetch('/api/wallets',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({address:a,label:l})});location.reload();}
async function removeWallet(a){await fetch('/api/wallets/'+a,{method:'DELETE'});location.reload();}
async function updateAlert(k,v){await fetch('/api/alerts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({[k]:v})});}</script>
</body></html>`;
}

Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  async fetch(req) {
    const url = new URL(req.url);
    const path = url.pathname;
    const headers = { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" };

    if (path === "/" || path === "") {
      return new Response(dashboardHTML(), { headers: { "Content-Type": "text/html" } });
    }

    if (path === "/api/wallets" && req.method === "POST") {
      const body = await req.json() as any;
      if (!body.address) return new Response(JSON.stringify({ error: "address required" }), { status: 400, headers });
      if (store.wallets.some(w => w.address.toLowerCase() === body.address.toLowerCase())) {
        return new Response(JSON.stringify({ error: "already tracked" }), { status: 400, headers });
      }
      store.wallets.push({ address: body.address, label: body.label || "", totalEarned: 0, pendingCount: 0, completedCount: 0, claimedCount: 0, bounties: [], lastChecked: 0 });
      saveStore(store);
      await syncWallets();
      return new Response(JSON.stringify({ ok: true }), { headers });
    }

    if (path.startsWith("/api/wallets/") && req.method === "DELETE") {
      const addr = path.split("/api/wallets/")[1];
      store.wallets = store.wallets.filter(w => w.address.toLowerCase() !== addr.toLowerCase());
      saveStore(store);
      return new Response(JSON.stringify({ ok: true }), { headers });
    }

    if (path === "/api/wallets" && req.method === "GET") {
      return new Response(JSON.stringify(store.wallets), { headers });
    }

    if (path === "/api/alerts" && req.method === "POST") {
      const body = await req.json() as any;
      Object.assign(store.alerts, body);
      saveStore(store);
      return new Response(JSON.stringify(store.alerts), { headers });
    }

    if (path === "/api/sync") {
      await syncWallets();
      return new Response(JSON.stringify({ ok: true, wallets: store.wallets.length }), { headers });
    }

    if (path === "/health") {
      return new Response(JSON.stringify({ status: "ok", wallets: store.wallets.length }), { headers });
    }

    return new Response("Not found", { status: 404 });
  },
});

console.log(`Wallet Health Monitor on http://localhost:${PORT}`);
setInterval(syncWallets, POLL_INTERVAL);
syncWallets();
