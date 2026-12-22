// Nym RPC Privacy Shield — versi browser (22 Dec 2026)
// Tunnel mixnet jalan di browser pengguna: @nymproject/mix-fetch memuat
// smolmix-wasm di Web Worker (Blob URL) lewat @nymproject/mix-tunnel.
// Direct = fetch biasa dari browser, Private = mixFetch lewat mixnet.
// Browser CORS tidak berlaku untuk mixFetch (request keluar dari exit
// gateway/IPR, bukan dari origin halaman); RPC BSC testnet dan ipify
// dua-duanya mengirim access-control-allow-origin: * untuk mode Direct.
// Read-only, BSC testnet, tanpa private key.

const RPC_TESTNET = 'https://data-seed-prebsc-1-s1.binance.org:8545';
const IP_ECHO = 'https://api.ipify.org?format=json';
// Flow BNB ketiga: baca kontrak (eth_call balanceOf WBNB testnet,
// symbol() terverifikasi "WBNB" 22 Dec 2026), kelas method beda dari
// eth_chainId/eth_blockNumber/eth_getBalance.
const WBNB_TESTNET = '0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd';
const TIMEOUT_MS = 60_000;

const $ = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString('id-ID');

let mixFetch = null;
let tunnelSetupMs = null;
let tunnelError = null;
let tunnelState = 'idle'; // idle | warming | ready | error
// Angka keberhasilan bootstrap: tiap percobaan setup dicatat apa adanya.
const bootstrapAttempts = [];

function setTunnelUI() {
  const el = $('tunnel');
  el.className = 'pill ' + (tunnelState === 'error' ? 'idle' : tunnelState);
  el.textContent = {
    idle: 'belum mulai',
    warming: 'menghangatkan di browser… (bisa 0,5–2,5 menit)',
    ready: 'siap (WASM + Web Worker di browser ini)',
    error: 'gagal',
  }[tunnelState];
  $('tunnelInfo').textContent = tunnelSetupMs
    ? `setup ${fmt(tunnelSetupMs)} ms`
    : (tunnelError || '');
}

// Warm-up tunnel saat halaman dibuka, bukan saat tombol ditekan.
// Dynamic import: bundle wasm+worker ~18 MB, jangan blokir render awal.
const tunnelReady = (async () => {
  tunnelState = 'warming'; setTunnelUI();
  const t0 = performance.now();
  const mod = await import('@nymproject/mix-fetch');
  // Gateway/API bootstrap bisa gagal sesaat (teramati di uji browser lokal:
  // nym-api timeout, WSS gateway putus). Retry setup sampai 3x; tunnel
  // one-shot hanya setelah berhasil.
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const attemptT0 = performance.now();
    try {
      await mod.setupMixTunnel({
        disableCoverTraffic: true,   // trade-off: latensi rendah, traffic-analysis lebih lemah — disebut di UI
        disablePoissonTraffic: true,
        connectTimeoutMs: 180_000,
        iprAttemptTimeoutMs: 30_000,
        iprMaxAttempts: 5,
        debug: new URLSearchParams(location.search).has('debug'),
      });
      mixFetch = mod.mixFetch;
      bootstrapAttempts.push({ attempt, ok: true, ms: Math.round(performance.now() - attemptT0) });
      tunnelError = attempt > 1 ? `berhasil di percobaan ${attempt}/3` : null;
      tunnelSetupMs = Math.round(performance.now() - t0);
      tunnelState = 'ready';
      setTunnelUI();
      return;
    } catch (e) {
      lastErr = e;
      bootstrapAttempts.push({ attempt, ok: false, ms: Math.round(performance.now() - attemptT0), error: String(e?.message || e).slice(0, 200) });
      tunnelError = `percobaan ${attempt}/3 gagal: ${String(e?.message || e).slice(0, 160)}`;
      setTunnelUI();
      if (attempt < 3) await new Promise((r) => setTimeout(r, 3000));
    }
  }
  tunnelState = 'error';
  setTunnelUI();
  throw lastErr;
})();
// Jangan biarkan unhandled rejection kalau pengguna tidak pernah klik Private.
tunnelReady.catch(() => {});

function withTimeout(promise, ms = TIMEOUT_MS) {
  return Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout ${ms / 1000}s`)), ms)),
  ]);
}

async function timed(fn) {
  const t0 = performance.now();
  const out = await withTimeout(fn());
  return { ...out, latencyMs: Math.round(performance.now() - t0) };
}

async function rpc(fetchFn, method, params) {
  const res = await fetchFn(RPC_TESTNET, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const json = await res.json();
  if (json.error) throw new Error(`${method}: ${json.error.message}`);
  return json.result;
}

const hexToBig = (h) => BigInt(h);
const weiToBnb = (wei) => {
  const s = wei.toString().padStart(19, '0');
  return `${s.slice(0, -18)}.${s.slice(-18).replace(/0+$/, '') || '0'}`;
};

async function runQuery(mode, address) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address || '')) throw new Error('alamat tidak valid');
  let fetchFn = fetch;
  if (mode === 'private') {
    // Fail-closed: kalau tunnel gagal, query Private BERHENTI di sini.
    // Tidak ada cabang fallback ke fetch biasa di mode Private — diam-diam
    // bocor ke koneksi langsung adalah kegagalan terburuk demo privasi.
    try {
      await tunnelReady;
    } catch (e) {
      throw new Error(`tunnel mixnet gagal (${String(e?.message || e).slice(0, 120)}) — mode Private dibatalkan, TIDAK fallback ke koneksi biasa`);
    }
    if (!mixFetch) throw new Error('tunnel mixnet tidak siap — mode Private dibatalkan, TIDAK fallback ke koneksi biasa');
    fetchFn = mixFetch;
  }
  const ip = await timed(async () => {
    const r = await fetchFn(IP_ECHO);
    const j = await r.json();
    return { ip: j.ip };
  });
  const chain = await timed(async () => ({ chainId: Number(hexToBig(await rpc(fetchFn, 'eth_chainId', []))) }));
  const block = await timed(async () => ({ blockNumber: Number(hexToBig(await rpc(fetchFn, 'eth_blockNumber', []))) }));
  const balance = await timed(async () => {
    const wei = hexToBig(await rpc(fetchFn, 'eth_getBalance', [address, 'latest']));
    return { balanceWei: wei.toString(), balanceBnb: weiToBnb(wei) };
  });
  // Flow ketiga: eth_call balanceOf(address) ke kontrak WBNB testnet.
  const wbnb = await timed(async () => {
    const data = '0x70a08231' + address.slice(2).toLowerCase().padStart(64, '0');
    const wei = hexToBig(await rpc(fetchFn, 'eth_call', [{ to: WBNB_TESTNET, data }, 'latest']));
    return { wbnbWei: wei.toString(), wbnbBalance: weiToBnb(wei) };
  });
  return {
    mode, address, rpc: RPC_TESTNET,
    ipSeenByServer: ip.ip, ipLatencyMs: ip.latencyMs,
    chainId: chain.chainId, chainLatencyMs: chain.latencyMs,
    blockNumber: block.blockNumber, blockLatencyMs: block.latencyMs,
    balanceBnb: balance.balanceBnb, balanceWei: balance.balanceWei, balanceLatencyMs: balance.latencyMs,
    wbnbBalance: wbnb.wbnbBalance, wbnbWei: wbnb.wbnbWei, wbnbLatencyMs: wbnb.latencyMs,
    totalLatencyMs: ip.latencyMs + chain.latencyMs + block.latencyMs + balance.latencyMs + wbnb.latencyMs,
  };
}

function render(el, r) {
  el.innerHTML = `<table>
    <tr><td>IP yang dilihat server</td><td>${r.ipSeenByServer}</td></tr>
    <tr><td>chainId</td><td>${r.chainId}</td></tr>
    <tr><td>blockNumber</td><td>${fmt(r.blockNumber)}</td></tr>
    <tr><td>balance</td><td>${r.balanceBnb} tBNB</td></tr>
    <tr><td>WBNB balanceOf (eth_call)</td><td>${r.wbnbBalance} WBNB</td></tr>
    <tr><td>latensi IP / chain / block / balance / WBNB</td><td>${fmt(r.ipLatencyMs)} / ${fmt(r.chainLatencyMs)} / ${fmt(r.blockLatencyMs)} / ${fmt(r.balanceLatencyMs)} / ${fmt(r.wbnbLatencyMs)} ms</td></tr>
    <tr><td>total</td><td>${fmt(r.totalLatencyMs)} ms</td></tr>
  </table>`;
}

async function run(modes) {
  $('err').textContent = '';
  document.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  const results = {};
  try {
    for (const m of modes) {
      results[m] = await runQuery(m, $('addr').value.trim());
      render($(m), results[m]);
    }
    return results;
  } catch (e) {
    $('err').textContent = 'Gagal: ' + e.message;
    throw e;
  } finally {
    document.querySelectorAll('button').forEach((b) => { b.disabled = false; });
  }
}

$('compare').onclick = () => run(['direct', 'private']).catch(() => {});
$('onlyDirect').onclick = () => run(['direct']).catch(() => {});
$('onlyPrivate').onclick = () => run(['private']).catch(() => {});

// Hook untuk uji headless (CDP): tunggu tunnel, jalankan perbandingan,
// baca hasil terstruktur tanpa mengorek DOM.
window.__nymDemo = {
  tunnelReady,
  get state() { return { tunnelState, tunnelSetupMs, tunnelError, bootstrapAttempts }; },
  compare: (address) => {
    if (address) $('addr').value = address;
    return run(['direct', 'private']);
  },
  runQuery,
};
