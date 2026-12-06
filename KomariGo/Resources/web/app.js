(function () {
  "use strict";

  var CFG_KEY = "komari_android_config_v2";
  var reqSeq = 1, pendingReqs = {}, configResolve = null;

  var state = {
    screen: "login",
    config: { host: "", username: "", token: "", refreshSec: 5, guestMode: false, lastPayload: null },
    publicInfo: null, user: null, nodes: [], recentByUuid: {}, pingByUuid: {},
    lastUpdatedAt: 0, isOfflineCache: false, loadingOverview: false, animateCards: true,
    refreshTimer: null, detailUuid: null, detailHours: 6, detailLoadType: "cpu",
    detailLoadRecords: [], expandedRating: {}, confirmCallback: null,
    toastTimer: null, longPressTriggered: false
  };

  function $(id) { return document.getElementById(id); }
  function bridge() { return window.NativeBridge || null; }
  function isMockMode() { return window.__MOCK__ === true || /[?&]mock=1(?:&|$)/.test(window.location.search || ""); }
  function hasBridge() { var b = bridge(); return Boolean(b && typeof b.request === "function"); }

  function vibrate(ms) {
    try {
      var b = bridge();
      if (b && typeof b.vibrate === "function") { b.vibrate(ms || 8); return; }
      if (navigator.vibrate) navigator.vibrate(ms || 8);
    } catch (e) {}
  }

  function showToast(msg) {
    if (!msg) return;
    var text = String(msg), el = $("toast");
    if (!el) {
      var b = bridge();
      if (b && typeof b.toast === "function") b.toast(text);
      return;
    }
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2200);
  }

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* ==================== 配置读写 ==================== */
  window.__bridgeConfig = function (jsonStr) {
    if (typeof configResolve === "function") { var fn = configResolve; configResolve = null; fn(jsonStr); }
  };

  function parseJsonObj(raw) {
    if (!raw || typeof raw !== "string") return null;
    try { var obj = JSON.parse(raw); return obj && typeof obj === "object" ? obj : null; } catch (e) { return null; }
  }

  function mergeConfig(localObj, nativeObj) {
    var out = {};
    [localObj, nativeObj].forEach(function (src) {
      if (!src) return;
      for (var k in src) {
        if (Object.prototype.hasOwnProperty.call(src, k) && src[k] !== undefined) out[k] = src[k];
      }
    });
    return Object.keys(out).length ? out : null;
  }

  function readNativeConfigSync() {
    var b = bridge();
    if (!b || typeof b.getConfig !== "function") return null;
    try { return parseJsonObj(b.getConfig()); } catch (e) { return null; }
  }

  function loadConfig() {
    return new Promise(function (resolve) {
      var localObj = null;
      try { localObj = parseJsonObj(localStorage.getItem(CFG_KEY)); } catch (e) {}
      var b = bridge();
      if (!b || typeof b.getConfig !== "function") { resolve(localObj); return; }
      var settled = false;
      var finish = function (raw) {
        if (settled) return;
        settled = true;
        resolve(mergeConfig(localObj, typeof raw === "string" ? parseJsonObj(raw) : raw));
      };
      configResolve = finish;
      try {
        var ret = b.getConfig();
        if (typeof ret === "string" && ret.trim()) { finish(ret); return; }
      } catch (e) { finish(null); return; }
      setTimeout(function () { finish(null); }, 450);
    });
  }

  function saveConfig(partial, syncNative) {
    if (partial) {
      for (var k in partial) {
        if (Object.prototype.hasOwnProperty.call(partial, k)) state.config[k] = partial[k];
      }
    }
    try { localStorage.setItem(CFG_KEY, JSON.stringify(state.config)); } catch (e) {}
    if (syncNative === false) return;
    var b = bridge();
    if (b && typeof b.setConfig === "function") {
      try {
        b.setConfig(JSON.stringify({
          host: state.config.host || "", username: state.config.username || "",
          token: state.config.token || "", refreshSec: Number(state.config.refreshSec) || 0
        }));
      } catch (e) {}
    }
  }

  /* ==================== 原生桥请求 ==================== */
  window.__bridgeResult = function (reqId, ok, status, body) {
    var key = String(reqId), entry = pendingReqs[key];
    if (!entry) return;
    clearTimeout(entry.timer);
    delete pendingReqs[key];
    entry.resolve({ ok: Boolean(ok), status: Number(status || 0), body: body });
  };

  function rawBridgeCall(method, path, bodyObj) {
    var bodyStr = bodyObj ? JSON.stringify(bodyObj) : null;
    if (isMockMode() && typeof window.__mockRequest === "function") {
      return window.__mockRequest(method, path, bodyStr);
    }
    if (!hasBridge()) return Promise.reject(new Error("当前非 App 环境，请使用 ?mock=1 参数预览"));
    return new Promise(function (resolve, reject) {
      var id = String(reqSeq++);
      var timer = setTimeout(function () { delete pendingReqs[id]; reject(new Error("请求超时，请检查网络或服务器地址")); }, 17000);
      pendingReqs[id] = { resolve: resolve, timer: timer };
      try { bridge().request(id, method, path, bodyStr); } catch (err) {
        clearTimeout(timer); delete pendingReqs[id]; reject(new Error("原生桥调用失败"));
      }
    });
  }

  function apiRequest(method, path, bodyObj, opts) {
    var options = opts || {};
    return rawBridgeCall(method, path, bodyObj).then(function (res) {
      var text = typeof res.body === "string" ? res.body.trim() : "";
      if (!res.ok && !text) {
        var netErr = new Error(res.status ? ("网络错误 (" + res.status + ")") : "网络连接失败");
        netErr.isNetwork = true; throw netErr;
      }
      if (!text || text.charAt(0) === "<") {
        var htmlErr = new Error("接口不可用"); htmlErr.noRetry = true; throw htmlErr;
      }
      var data;
      try { data = JSON.parse(text); } catch (e) {
        var pErr = new Error("接口不可用"); pErr.noRetry = true; throw pErr;
      }
      if (data && data.status === "error") {
        var msg = data.message || "请求失败", apiErr = new Error(msg);
        if (/unauthor/i.test(msg) || res.status === 401) {
          apiErr.isAuth = true; if (!options.ignoreAuth) handleUnauthorized();
        }
        throw apiErr;
      }
      if (res.status === 401) {
        var authErr = new Error("登录已过期，请重新连接"); authErr.isAuth = true;
        if (!options.ignoreAuth) handleUnauthorized();
        throw authErr;
      }
      return data;
    });
  }

  function handleUnauthorized() {
    if (state.screen === "login") return;
    var wasGuest = state.config.guestMode;
    stopAutoRefresh(); saveConfig({ token: "", guestMode: false }); state.user = null;
    navigateTo("login");
    showLoginError(wasGuest ? "该站点未开放公开访问，请登录连接" : "登录已失效，请重新验证连接");
  }

  /* ==================== 格式化与评级算法 ==================== */
  function formatScale(val, units) {
    var v = Math.max(0, Number(val) || 0), idx = 0;
    while (v >= 1024 && idx < units.length - 1) { v /= 1024; idx++; }
    var num = idx === 0 ? String(Math.round(v)) : v.toFixed(1);
    return { num: num, unit: units[idx], text: num + " " + units[idx] };
  }
  function formatSpeed(bps) { return formatScale(bps, ["B/s", "KB/s", "MB/s", "GB/s"]).text; }
  function splitSpeed(bps) { return formatScale(bps, ["B/s", "KB/s", "MB/s", "GB/s"]); }
  function formatBytes(b) { return formatScale(b, ["B", "KB", "MB", "GB", "TB"]).text; }
  function splitBytes(b) { return formatScale(b, ["B", "KB", "MB", "GB", "TB"]); }

  function formatBytesShort(b) {
    var v = Number(b) || 0;
    if (v >= 1099511627776) return Math.round(v / 1099511627776) + "TB";
    if (v >= 1073741824) return Math.round(v / 1073741824) + "GB";
    if (v >= 1048576) return Math.round(v / 1048576) + "MB";
    return formatBytes(v);
  }

  function formatPct(num) {
    var r = Math.round(Math.max(0, Math.min(100, Number(num) || 0)) * 10) / 10;
    return (r % 1 === 0 ? r.toFixed(0) : r.toFixed(1)) + "%";
  }

  function getCpuPct(rec) {
    if (!rec || !rec.cpu) return 0;
    var raw = Number(rec.cpu.usage) || 0;
    return Math.max(0, Math.min(100, raw <= 1 ? raw * 100 : raw));
  }

  function isNodeOnline(rec) {
    if (!rec) return false;
    if (!rec.updated_at) return true;
    var ts = Date.parse(rec.updated_at);
    return isNaN(ts) ? true : (Date.now() - ts) < 120000;
  }

  function pad2(n) { return n < 10 ? "0" + n : String(n); }
  function formatClock(ts, withSec) {
    var d = new Date(ts || Date.now()), s = pad2(d.getHours()) + ":" + pad2(d.getMinutes());
    return withSec ? s + ":" + pad2(d.getSeconds()) : s;
  }

  function formatUptime(sec) {
    var s = Math.max(0, Math.floor(Number(sec) || 0));
    var d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    if (d > 0) return d + " 天 " + h + " 小时";
    return h > 0 ? (h + " 小时 " + m + " 分") : (Math.max(1, m) + " 分钟");
  }

  function formatRelative(isoStr) {
    var ts = Date.parse(isoStr);
    if (isNaN(ts)) return "刚刚";
    var diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diff < 5) return "刚刚";
    if (diff < 60) return diff + " 秒前";
    if (diff < 3600) return Math.floor(diff / 60) + " 分钟前";
    if (diff < 86400) return Math.floor(diff / 3600) + " 小时前";
    return Math.floor(diff / 86400) + " 天前";
  }

  function formatCycle(days) {
    var d = Number(days), map = { 365: "年", 180: "半年", 90: "季", 30: "月", 7: "周", 1: "天" };
    return map[d] || (d > 0 ? d + "天" : "期");
  }

  function calcDaysLeft(expiredAt) {
    if (!expiredAt) return null;
    var ts = Date.parse(expiredAt);
    return isNaN(ts) ? null : Math.ceil((ts - Date.now()) / 86400000);
  }

  function shortCpuName(name) {
    return name ? String(name).replace(/\(R\)|\(TM\)|Processor|CPU|@.*$/gi, "").replace(/\b\d+-Core\b/gi, "").replace(/\s+/g, " ").trim() : "CPU";
  }

  function barColor(pct, baseColor) { return pct > 85 ? "var(--rose)" : (pct >= 60 ? "var(--amber)" : baseColor); }

  function getTrafficUsed(node, rec) {
    if (!rec || !rec.network) return 0;
    var up = Number(rec.network.totalUp) || 0, down = Number(rec.network.totalDown) || 0;
    var t = (node.traffic_limit_type || "max").toLowerCase();
    return t === "sum" ? up + down : (t === "up" ? up : (t === "down" ? down : Math.max(up, down)));
  }

  function extractPingTasks(pingPayload) {
    var data = pingPayload && pingPayload.data ? pingPayload.data : pingPayload;
    if (!data) return [];
    if (Array.isArray(data.tasks) && data.tasks.length) {
      return data.tasks.map(function (t, i) {
        return { id: t.id != null ? t.id : i + 1, name: t.name || ("线路" + (i + 1)),
          avg: Number(t.avg) || 0, min: Number(t.min) || 0, max: Number(t.max) || 0, loss: Number(t.loss) || 0 };
      });
    }
    var recs = Array.isArray(data.records) ? data.records : [], groups = {};
    for (var i = 0; i < recs.length; i++) {
      var r = recs[i], tid = r.task_id != null ? r.task_id : 1;
      if (!groups[tid]) groups[tid] = { vals: [], total: 0, lost: 0 };
      groups[tid].total++;
      if (Number(r.value) < 0) groups[tid].lost++; else groups[tid].vals.push(Number(r.value));
    }
    return Object.keys(groups).map(function (tid, idx) {
      var g = groups[tid], sum = 0, minV = g.vals.length ? g.vals[0] : 0, maxV = minV;
      for (var j = 0; j < g.vals.length; j++) {
        sum += g.vals[j]; if (g.vals[j] < minV) minV = g.vals[j]; if (g.vals[j] > maxV) maxV = g.vals[j];
      }
      return { id: tid, name: "线路" + (idx + 1), avg: g.vals.length ? Math.round(sum / g.vals.length) : 0,
        min: Math.round(minV), max: Math.round(maxV), loss: g.total ? (g.lost / g.total) * 100 : 0 };
    });
  }

  function summarizeCarriers(pingPayload) {
    var tasks = extractPingTasks(pingPayload), buckets = { ct: [], cu: [], cm: [], other: [] };
    for (var i = 0; i < tasks.length; i++) {
      var t = tasks[i];
      if (/电信/.test(t.name)) buckets.ct.push(t);
      else if (/联通/.test(t.name)) buckets.cu.push(t);
      else if (/移动/.test(t.name)) buckets.cm.push(t);
      else buckets.other.push(t);
    }
    function merge(label, list) {
      if (!list.length) return { label: label, avg: null, min: null, max: null, loss: null };
      var valid = list.filter(function (x) { return x.avg > 0; });
      return {
        label: label,
        avg: valid.length ? Math.round(valid.reduce(function (a, b) { return a + b.avg; }, 0) / valid.length) : null,
        min: valid.length ? Math.min.apply(null, valid.map(function (x) { return x.min || x.avg; })) : null,
        max: valid.length ? Math.max.apply(null, valid.map(function (x) { return x.max || x.avg; })) : null,
        loss: list.reduce(function (a, b) { return a + b.loss; }, 0) / list.length
      };
    }
    var rows = [merge("电信", buckets.ct), merge("联通", buckets.cu), merge("移动", buckets.cm)];
    if (rows[0].avg === null && rows[1].avg === null && rows[2].avg === null && buckets.other.length) {
      rows = buckets.other.slice(0, 3).map(function (t, i) {
        return { label: t.name || ("线路" + (i + 1)), avg: t.avg || null, min: t.min || null, max: t.max || null, loss: t.loss };
      });
    }
    var bInfo = pingPayload && pingPayload.data && pingPayload.data.basic_info ? pingPayload.data.basic_info[0] : null;
    return { rows: rows, tasks: tasks, basicInfo: bInfo };
  }

  function calcNodeRating(pingPayload) {
    var s = summarizeCarriers(pingPayload), valid = s.tasks.filter(function (t) { return t.avg > 0; });
    var avgMs = null, lossPct = 0;
    if (valid.length) {
      avgMs = valid.reduce(function (a, t) { return a + t.avg; }, 0) / valid.length;
      lossPct = s.tasks.reduce(function (a, t) { return a + t.loss; }, 0) / s.tasks.length;
    } else if (s.basicInfo && s.basicInfo.min > 0) {
      avgMs = (Number(s.basicInfo.min) + Number(s.basicInfo.max || s.basicInfo.min)) / 2;
      lossPct = Number(s.basicInfo.loss) || 0;
    }
    if (avgMs === null) return null;
    var baseTbl = [[20,98],[30,95],[45,90],[65,83],[90,78],[120,70],[160,60],[220,50],[300,40],[450,28]];
    var base = 12;
    for (var i = 0; i < baseTbl.length; i++) { if (avgMs <= baseTbl[i][0]) { base = baseTbl[i][1]; break; } }
    var score = Math.round(Math.max(0, base - Math.min(25, lossPct * 3)));
    var tiers = [
      [92, "丝滑", "var(--emerald)", "rgba(52,211,153,.22)", "rgba(52,211,153,.4)"],
      [80, "优秀", "var(--emerald)", "rgba(52,211,153,.22)", "rgba(52,211,153,.4)"],
      [68, "良好", "var(--cyan)",    "rgba(56,225,255,.22)", "rgba(56,225,255,.4)"],
      [54, "一般", "var(--blue)",    "rgba(96,165,250,.22)", "rgba(96,165,250,.4)"],
      [38, "拥塞", "var(--amber)",   "rgba(251,191,36,.22)", "rgba(251,191,36,.4)"],
      [0,  "劣化", "var(--rose)",    "rgba(251,113,133,.22)", "rgba(251,113,133,.4)"]
    ];
    var tier = tiers[tiers.length - 1];
    for (var j = 0; j < tiers.length; j++) { if (score >= tiers[j][0]) { tier = tiers[j]; break; } }
    return { score: score, label: tier[1], color: tier[2], bg: tier[3], border: tier[4], avgMs: Math.round(avgMs), lossPct: Math.round(lossPct * 10) / 10 };
  }

  /* ==================== 导航与弹窗 ==================== */
  function navigateTo(screenName) {
    state.screen = screenName;
    ["login", "overview", "detail", "settings"].forEach(function (name) {
      var el = $("screen-" + name);
      if (el) el.classList.toggle("active", name === screenName);
    });
    window.scrollTo(0, 0);
    if (screenName === "overview" || screenName === "detail") scheduleAutoRefresh();
    else stopAutoRefresh();
  }

  window.__goBack = function () {
    if ($("confirm-modal").classList.contains("open")) { closeConfirm(); return true; }
    if ($("share-drawer").classList.contains("open")) { closeDrawer(); return true; }
    if (state.screen === "detail" || state.screen === "settings") { navigateTo("overview"); return true; }
    return false;
  };

  function openConfirm(title, desc, okText, onConfirm) {
    $("confirm-title").textContent = title;
    $("confirm-desc").textContent = desc;
    $("btn-confirm-ok").textContent = okText || "确定";
    state.confirmCallback = onConfirm;
    $("confirm-modal").classList.add("open");
    $("confirm-modal").setAttribute("aria-hidden", "false");
  }
  function closeConfirm() {
    $("confirm-modal").classList.remove("open");
    $("confirm-modal").setAttribute("aria-hidden", "true");
    state.confirmCallback = null;
  }

  function openShareDrawer(mode) {
    vibrate(8);
    var titles = { online: "在线节点 · 状态列表", down: "下行 · 各节点占比", up: "上行 · 各节点占比", total: "累计流量 · 各节点占比" };
    $("drawer-title").textContent = titles[mode] || "各节点占比";
    if (mode === "online") {
      var statusItems = state.nodes.map(function (node) {
        var rec = state.recentByUuid[node.uuid], online = isNodeOnline(rec);
        return { node: node, rec: rec, online: online };
      }).sort(function (a, b) {
        if (a.online !== b.online) return a.online ? -1 : 1;
        return 0;
      });
      $("drawer-list").innerHTML = statusItems.map(function (it) {
        var dotCls = it.online ? "pulse-dot" : "offline-dot";
        var statusText = it.online
          ? ("在线" + (it.rec && it.rec.uptime ? (" · " + formatUptime(it.rec.uptime)) : ""))
          : "离线";
        return '<div class="drawer-item status-only"><div class="drawer-item-top"><span class="drawer-item-node">' +
          '<span class="' + dotCls + '" aria-hidden="true"></span><span class="drawer-item-name">' +
          esc((it.node.region ? it.node.region + " " : "") + it.node.name) + '</span></span>' +
          '<span class="drawer-item-val tabular-nums ' + (it.online ? "is-online" : "is-offline") + '">' + esc(statusText) + '</span></div></div>';
      }).join("") || '<p class="topbar-sub">暂无节点数据</p>';
      $("share-drawer").classList.add("open");
      $("share-drawer").setAttribute("aria-hidden", "false");
      return;
    }
    var items = state.nodes.map(function (node) {
      var rec = state.recentByUuid[node.uuid], online = isNodeOnline(rec), val = 0;
      if (rec && rec.network) {
        val = mode === "down" ? (online ? Number(rec.network.down) || 0 : 0)
          : (mode === "up" ? (online ? Number(rec.network.up) || 0 : 0) : (Number(rec.network.totalDown) || 0) + (Number(rec.network.totalUp) || 0));
      }
      return { node: node, val: val };
    }).sort(function (a, b) { return b.val - a.val; });

    var sum = items.reduce(function (a, it) { return a + it.val; }, 0);
    var color = mode === "down" ? "var(--cyan)" : (mode === "up" ? "var(--violet)" : "var(--amber)");
    $("drawer-list").innerHTML = items.map(function (it) {
      var pct = sum > 0 ? (it.val / sum) * 100 : 0;
      var valText = mode === "total" ? formatBytes(it.val) : formatSpeed(it.val);
      return '<div class="drawer-item"><div class="drawer-item-top"><span class="drawer-item-name">' +
        esc((it.node.region ? it.node.region + " " : "") + it.node.name) + '</span><span class="drawer-item-val tabular-nums">' +
        esc(valText) + ' · ' + pct.toFixed(1) + '%</span></div><div class="prog-track"><div class="prog-fill" style="width:' +
        pct.toFixed(1) + '%;background:' + color + '"></div></div></div>';
    }).join("") || '<p class="topbar-sub">暂无节点数据</p>';
    $("share-drawer").classList.add("open");
    $("share-drawer").setAttribute("aria-hidden", "false");
  }
  function closeDrawer() {
    $("share-drawer").classList.remove("open");
    $("share-drawer").setAttribute("aria-hidden", "true");
  }

  /* ==================== 1. 连接页 ==================== */
  function normalizeHost(input) {
    var s = String(input || "").trim();
    if (!s) return "";
    if (!/^https?:\/\//i.test(s)) s = "https://" + s;
    return s.replace(/\/+$/, "");
  }

  function showLoginError(msg) {
    var box = $("login-error"), card = $("login-form");
    box.textContent = msg; box.classList.remove("hidden");
    card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
  }
  function clearLoginError() { $("login-error").classList.add("hidden"); $("login-error").textContent = ""; }
  function setLoginLoading(loading) {
    var btn = $("btn-connect"); btn.disabled = loading;
    btn.querySelector(".btn-text").textContent = loading ? "连接中..." : "连接";
    btn.querySelector(".btn-spinner").classList.toggle("hidden", !loading);
  }

  function initLoginEvents() {
    $("btn-toggle-pwd").addEventListener("click", function () {
      var input = $("input-pass"), show = input.type === "password";
      input.type = show ? "text" : "password";
      $("icon-eye-open").classList.toggle("hidden", show);
      $("icon-eye-closed").classList.toggle("hidden", !show);
    });
    $("btn-toggle-tfa").addEventListener("click", function () {
      var open = this.getAttribute("aria-expanded") !== "true";
      this.setAttribute("aria-expanded", String(open));
      $("tfa-box").classList.toggle("open", open);
      if (open) $("input-tfa").focus();
    });
    $("input-tfa").addEventListener("input", function () {
      var v = this.value.replace(/\D/g, "").slice(0, 6); this.value = v;
      if (v.length === 6 && !$("tfa-box").classList.contains("open")) {
        $("btn-toggle-tfa").setAttribute("aria-expanded", "true"); $("tfa-box").classList.add("open");
      }
    });
    $("input-host").addEventListener("blur", function () { if (this.value.trim()) this.value = normalizeHost(this.value); });

    $("login-form").addEventListener("submit", function (e) {
      e.preventDefault(); clearLoginError();
      var host = normalizeHost($("input-host").value);
      if (!host && !isMockMode()) { showLoginError("请输入服务器地址"); return; }
      $("input-host").value = host || "https://komari.mock";
      var username = $("input-user").value.trim(), password = $("input-pass").value, tfa = $("input-tfa").value.trim();
      if (!isMockMode() && (!username || !password)) { showLoginError("请输入用户名和密码，或选择「只浏览公开数据」"); return; }
      saveConfig({ host: host || "https://komari.mock", username: username, guestMode: false });
      setLoginLoading(true);
      var payload = { username: username, password: password };
      if (tfa) payload["2fa_code"] = tfa;
      apiRequest("POST", "/api/login", payload, { ignoreAuth: true }).then(function (res) {
        var bodyTok = res && res.data && res.data["set-cookie"] ? res.data["set-cookie"].session_token : "";
        var nativeCfg = readNativeConfigSync();
        saveConfig({ host: state.config.host, username: username, token: bodyTok || (nativeCfg && nativeCfg.token) || state.config.token || "", guestMode: false });
        vibrate(8); state.animateCards = true; navigateTo("overview"); return refreshOverview(true);
      }).catch(function (err) {
        if (/2fa|two.?factor|otp|验证/i.test(err.message || "")) {
          $("btn-toggle-tfa").setAttribute("aria-expanded", "true"); $("tfa-box").classList.add("open");
        }
        showLoginError(err.message || "连接失败，请检查地址与账号");
      }).finally(function () { setLoginLoading(false); });
    });

    $("btn-public-only").addEventListener("click", function () {
      clearLoginError();
      var host = normalizeHost($("input-host").value);
      if (!host && !isMockMode()) { showLoginError("请先输入服务器地址"); return; }
      $("input-host").value = host || "https://komari.mock";
      saveConfig({ host: host || "https://komari.mock", username: "", token: "", guestMode: true });
      setLoginLoading(true);
      apiRequest("GET", "/api/public", null, { ignoreAuth: true }).then(function (pubRes) {
        state.publicInfo = pubRes && pubRes.data ? pubRes.data : pubRes;
        vibrate(8); state.animateCards = true; navigateTo("overview"); return refreshOverview(true);
      }).catch(function (err) { showLoginError(err.message || "无法获取公开数据，可能为私有站点"); })
        .finally(function () { setLoginLoading(false); });
    });
  }

  /* ==================== 2. 概览页 ==================== */
  function renderSkeleton() {
    var hero = "", nodes = "";
    for (var i = 0; i < 4; i++) hero += '<div class="skeleton-card sk-hero"></div>';
    for (var j = 0; j < 3; j++) nodes += '<div class="skeleton-card sk-node"><div class="sk-line w65"></div><div class="sk-line w40"></div><div class="sk-line w90"></div><div class="sk-line w65"></div></div>';
    $("ov-hero").innerHTML = hero; $("ov-nodes").innerHTML = nodes; $("ov-state").classList.add("hidden");
  }

  function renderEmptyOrError(title, desc, showRetry) {
    $("ov-hero").innerHTML = ""; $("ov-nodes").innerHTML = "";
    var box = $("ov-state"); box.classList.remove("hidden");
    box.innerHTML = '<div class="state-circle"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>' +
      '<line x1="2" y1="2" x2="22" y2="22"/></svg></div><h2 class="state-title">' + esc(title) + '</h2><p class="state-desc">' + esc(desc) + '</p>' +
      (showRetry ? '<button type="button" id="btn-ov-retry" class="btn-retry pressable">重试</button>' : "");
    var retryBtn = $("btn-ov-retry");
    if (retryBtn) retryBtn.addEventListener("click", function () { vibrate(8); refreshOverview(true); });
  }

  function heroBtn(kind, label, cls, sp, sub) {
    return '<button type="button" class="hero-card clickable pressable" data-share="' + kind + '"><div class="hero-label"><span>' + label + '</span></div>' +
      '<div class="hero-val ' + cls + ' tabular-nums val-fade">' + esc(sp.num) + '<span class="unit">' + esc(sp.unit) + '</span></div>' +
      '<div class="hero-sub tabular-nums">' + esc(sub) + '</div></button>';
  }

  function renderOverview() {
    var nodes = state.nodes || [];
    $("ov-sitename").textContent = (state.publicInfo && state.publicInfo.sitename) || "Komari";
    var onlineCount = 0, sumDown = 0, sumUp = 0, totalDown = 0, totalUp = 0, weakCount = 0, nearExpiry = 0;
    for (var i = 0; i < nodes.length; i++) {
      var rec = state.recentByUuid[nodes[i].uuid], online = isNodeOnline(rec);
      if (online) onlineCount++;
      var _rt = online ? calcNodeRating(state.pingByUuid[nodes[i].uuid]) : null;
      if (_rt && _rt.score < 68) weakCount++;
      var _dl = calcDaysLeft(nodes[i].expired_at);
      if (_dl !== null && _dl >= 0 && _dl <= 30) nearExpiry++;
      if (rec && rec.network) {
        if (online) { sumDown += Number(rec.network.down) || 0; sumUp += Number(rec.network.up) || 0; }
        totalDown += Number(rec.network.totalDown) || 0; totalUp += Number(rec.network.totalUp) || 0;
      }
    }
    $("ov-subtitle").textContent = nodes.length + " 个节点 · " + onlineCount + " 在线 · 更新于 " + (state.lastUpdatedAt ? formatClock(state.lastUpdatedAt, true) : "--:--:--");

    var banner = $("ov-offline-banner");
    if (state.isOfflineCache && state.lastUpdatedAt) {
      banner.textContent = "网络不可用，显示上次数据 · " + formatClock(state.lastUpdatedAt, false);
      banner.classList.remove("hidden");
    } else banner.classList.add("hidden");

    if (!nodes.length) { renderEmptyOrError("暂无服务器节点", "当前面板还没有可展示的节点", true); return; }
    $("ov-state").classList.add("hidden");

    $("ov-hero").innerHTML =
      '<button type="button" class="hero-card clickable pressable" data-share="online"><div class="hero-label"><span>在线节点</span>' +
        (onlineCount > 0 ? '<span class="pulse-dot" aria-hidden="true"></span>' : '<span class="offline-dot" aria-hidden="true"></span>') +
      '</div><div class="hero-val tabular-nums val-fade">' + onlineCount + '<span class="unit">/ ' + nodes.length + '</span></div><div class="hero-sub' + (weakCount > 0 ? " hero-alert" : "") + '">' +
        (weakCount > 0 ? (weakCount + " 个网络需关注") : "实时运行状态") + '</div></button>' +
      heroBtn("down", "下行速率", "cyan", splitSpeed(sumDown), "累计 " + formatBytes(totalDown)) +
      heroBtn("up", "上行速率", "violet", splitSpeed(sumUp), "累计 " + formatBytes(totalUp)) +
      heroBtn("total", "累计流量", "amber", splitBytes(totalDown + totalUp), "↓ " + formatBytes(totalDown) + " · ↑ " + formatBytes(totalUp));

    var shareBtns = $("ov-hero").querySelectorAll("[data-share]");
    for (var s = 0; s < shareBtns.length; s++) {
      shareBtns[s].addEventListener("click", function () { openShareDrawer(this.getAttribute("data-share")); });
    }
    var listEl = $("ov-nodes");
    listEl.classList.toggle("entering", Boolean(state.animateCards));
    listEl.innerHTML = nodes.map(buildNodeCardHtml).join("");
    state.animateCards = false;
    bindNodeCardEvents();
  }

  function buildMiniBar(label, valText, pct, baseColor, isUnlimited) {
    var fillHtml;
    if (isUnlimited) {
      return '<div class="metric-item"><div class="metric-row"><span class="metric-k">' + esc(label) + '</span><span class="metric-v tabular-nums">' +
        esc(valText) + '</span></div><div class="prog-track prog-unlim"><span class="unlim-glyph">∞</span></div></div>';
    } else {
      var clamped = Math.max(0, Math.min(100, Number(pct) || 0));
      fillHtml = '<div class="prog-fill" style="width:' + clamped.toFixed(1) + '%;background:' + barColor(clamped, baseColor) + '"></div>';
    }
    return '<div class="metric-item"><div class="metric-row"><span class="metric-k">' + esc(label) + '</span><span class="metric-v tabular-nums">' +
      esc(valText) + '</span></div><div class="prog-track">' + fillHtml + '</div></div>';
  }

  function buildNodeCardHtml(node, idx) {
    var rec = state.recentByUuid[node.uuid], pingPayload = state.pingByUuid[node.uuid], online = isNodeOnline(rec);
    var cpuPct = online ? getCpuPct(rec) : 0;
    var memTotal = (rec && rec.ram && rec.ram.total) ? rec.ram.total : (node.mem_total || 0);
    var memPct = memTotal > 0 && online && rec && rec.ram ? Math.min(100, (rec.ram.used / memTotal) * 100) : 0;
    var diskTotal = (rec && rec.disk && rec.disk.total) ? rec.disk.total : (node.disk_total || 0);
    var diskPct = diskTotal > 0 && online && rec && rec.disk ? Math.min(100, (rec.disk.used / diskTotal) * 100) : 0;
    var hasLimit = Number(node.traffic_limit) > 0;
    var trafficPct = hasLimit ? Math.min(100, (getTrafficUsed(node, rec) / node.traffic_limit) * 100) : 0;

    var rating = online ? calcNodeRating(pingPayload) : null;
    var ratingHtml = !online ? '<span class="rating-pill" style="color:var(--text-3);background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.12)">离线</span>'
      : (rating ? '<button type="button" class="rating-pill" data-rating-toggle="' + esc(node.uuid) + '" style="color:' + rating.color + ';background:' + rating.bg + ';border-color:' + rating.border + '">' + rating.score + ' 分 · ' + esc(rating.label) + '</button>'
        : '<span class="rating-pill" style="color:var(--text-2);background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.14)">—</span>');
    var explainHtml = (online && rating && state.expandedRating[node.uuid])
      ? '<div class="rating-explain tabular-nums">三网平均延迟 ' + rating.avgMs + 'ms · 丢包 ' + rating.lossPct + '% · 分数越高越稳</div>' : "";
    var specText = [shortCpuName(node.cpu_name), (node.cpu_cores || 1) + "核", formatBytesShort(node.mem_total || 0),
      node.virtualization ? String(node.virtualization).toUpperCase() : ""].filter(Boolean).join(" · ");
    var pingHtml = summarizeCarriers(pingPayload).rows.map(function (c) {
      var has = online && c.avg !== null;
      var msCls = !has ? "" : (c.avg >= 300 ? " bad" : (c.avg >= 200 ? " warn" : ""));
      return '<span class="' + (has ? "ping-pill" : "ping-pill missing") + '">' + esc(c.label) + ' <span class="ms tabular-nums' + msCls + '">' + (has ? (c.avg + "ms") : "—") + '</span></span>';
    }).join("");

    var downSpeed = (online && rec && rec.network) ? formatSpeed(rec.network.down) : "0 B/s";
    var upSpeed = (online && rec && rec.network) ? formatSpeed(rec.network.up) : "0 B/s";
    var daysLeft = calcDaysLeft(node.expired_at), billing = [];
    if (Number(node.price) > 0) billing.push((node.currency || "$") + node.price + "/" + formatCycle(node.billing_cycle));
    if (daysLeft !== null) billing.push(daysLeft >= 0 ? ("剩 " + daysLeft + " 天") : "已到期");

    return '<article class="node-card pressable' + (online ? "" : " offline") + '" data-uuid="' + esc(node.uuid) + '" data-name="' + esc(node.name) + '" style="--i:' + idx + '">' +
      '<div class="node-head"><div class="node-title-wrap"><span class="' + (online ? "pulse-dot" : "offline-dot") + '" aria-hidden="true"></span>' +
      '<h2 class="node-name">' + esc(node.name) + '</h2>' + (node.region ? '<span class="node-region">' + esc(node.region) + '</span>' : "") + '</div>' + ratingHtml + '</div>' +
      explainHtml + '<div class="node-spec">' + esc(specText) + '</div><div class="metric-grid">' +
      buildMiniBar("CPU", formatPct(cpuPct), cpuPct, "var(--cyan)") + buildMiniBar("内存", formatPct(memPct), memPct, "var(--violet)") +
      buildMiniBar("磁盘", formatPct(diskPct), diskPct, "var(--blue)") + buildMiniBar("流量", hasLimit ? (formatBytesShort(getTrafficUsed(node, rec)) + " / " + formatBytesShort(node.traffic_limit)) : "无限", hasLimit ? trafficPct : 0, "var(--amber)", !hasLimit) +
      '</div><div class="ping-pills">' + pingHtml + '</div><div class="node-footer"><div class="node-rates tabular-nums">' +
      '<span class="rate-down">↓ ' + esc(downSpeed) + '</span><span class="rate-up">↑ ' + esc(upSpeed) + '</span></div>' +
      '<div class="node-billing' + (daysLeft !== null && daysLeft <= 60 ? (daysLeft <= 15 ? " expiring hot" : " expiring warn") : "") + ' tabular-nums">' + esc(billing.join(" · ") || "—") + '</div></div></article>';
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") { navigator.clipboard.writeText(text).catch(function () {}); return; }
    var ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (e) {} document.body.removeChild(ta);
  }

  function bindNodeCardEvents() {
    var rBtns = $("ov-nodes").querySelectorAll("[data-rating-toggle]");
    for (var r = 0; r < rBtns.length; r++) {
      rBtns[r].addEventListener("click", function (e) {
        e.stopPropagation(); vibrate(8);
        var uid = this.getAttribute("data-rating-toggle");
        state.expandedRating[uid] = !state.expandedRating[uid]; renderOverview();
      });
    }
    var cards = $("ov-nodes").querySelectorAll(".node-card");
    for (var i = 0; i < cards.length; i++) {
      (function (card) {
        var timer = null, startX = 0, startY = 0;
        var clear = function () { if (timer) { clearTimeout(timer); timer = null; } };
        card.addEventListener("touchstart", function (e) {
          state.longPressTriggered = false;
          if (e.target && e.target.closest && e.target.closest("[data-rating-toggle]")) return;
          var t = e.touches[0]; startX = t.clientX; startY = t.clientY;
          timer = setTimeout(function () {
            state.longPressTriggered = true; var name = card.getAttribute("data-name") || "";
            vibrate(14); copyText(name); showToast("已复制节点名称：" + name);
          }, 520);
        }, { passive: true });
        card.addEventListener("touchmove", function (e) {
          if (!timer) return;
          var t = e.touches[0]; if (Math.abs(t.clientX - startX) > 10 || Math.abs(t.clientY - startY) > 10) clear();
        }, { passive: true });
        card.addEventListener("touchend", clear);
        card.addEventListener("touchcancel", clear);
        card.addEventListener("click", function () {
          if (state.longPressTriggered) { state.longPressTriggered = false; return; }
          vibrate(8); openDetail(card.getAttribute("data-uuid"));
        });
      })(cards[i]);
    }
  }

  function fetchAllRecentAndPing(nodes) {
    return Promise.all(nodes.map(function (n) {
      var pRecent = apiRequest("GET", "/api/recent/" + encodeURIComponent(n.uuid)).then(function (res) {
        var arr = res && Array.isArray(res.data) ? res.data : (Array.isArray(res) ? res : []);
        state.recentByUuid[n.uuid] = arr.length ? arr[arr.length - 1] : null;
      }).catch(function () {});
      var pPing = apiRequest("GET", "/api/records/ping?uuid=" + encodeURIComponent(n.uuid) + "&hours=1")
        .then(function (res) { state.pingByUuid[n.uuid] = res; }).catch(function () {});
      return Promise.all([pRecent, pPing]);
    }));
  }

  function refreshOverview(showSkelIfEmpty) {
    if (state.loadingOverview) return Promise.resolve();
    state.loadingOverview = true;
    var refreshBtn = $("btn-ov-refresh"); refreshBtn.classList.add("spinning");
    if (showSkelIfEmpty && !state.nodes.length) renderSkeleton();

    var pPub = apiRequest("GET", "/api/public").then(function (r) { state.publicInfo = r && r.data ? r.data : r; }).catch(function () {});
    var pMe = state.config.guestMode ? Promise.resolve() : apiRequest("GET", "/api/me", null, { ignoreAuth: true }).then(function (r) { state.user = r && r.data ? r.data : r; }).catch(function () {});

    return Promise.all([pPub, pMe, apiRequest("GET", "/api/nodes")]).then(function (results) {
      var list = results[2] && Array.isArray(results[2].data) ? results[2].data : [];
      state.nodes = list.filter(function (n) { return !n.hidden; });
      return fetchAllRecentAndPing(state.nodes);
    }).then(function () {
      state.isOfflineCache = false; state.lastUpdatedAt = Date.now();
      saveConfig({ lastPayload: { publicInfo: state.publicInfo, nodes: state.nodes, recentByUuid: state.recentByUuid, pingByUuid: state.pingByUuid, ts: state.lastUpdatedAt } }, false);
      renderOverview();
    }).catch(function (err) {
      if (err && err.isAuth) return;
      var cached = state.config.lastPayload;
      if (cached && Array.isArray(cached.nodes) && cached.nodes.length) {
        state.publicInfo = cached.publicInfo || state.publicInfo; state.nodes = cached.nodes;
        state.recentByUuid = cached.recentByUuid || {}; state.pingByUuid = cached.pingByUuid || {};
        state.lastUpdatedAt = cached.ts || Date.now(); state.isOfflineCache = true; renderOverview();
      } else renderEmptyOrError("无法获取节点数据", (err && err.message) || "请检查网络连接后重试", true);
    }).finally(function () {
      state.loadingOverview = false;
      setTimeout(function () { refreshBtn.classList.remove("spinning"); }, 720);
    });
  }

  function scheduleAutoRefresh() {
    stopAutoRefresh();
    var sec = Number(state.config.refreshSec);
    if (!sec || sec <= 0) return;
    state.refreshTimer = setInterval(function () {
      if (state.screen === "overview") refreshOverview(false);
      else if (state.screen === "detail" && state.detailUuid) refreshDetailData(false);
    }, sec * 1000);
  }
  function stopAutoRefresh() { if (state.refreshTimer) { clearInterval(state.refreshTimer); state.refreshTimer = null; } }

  function initPullToRefresh() {
    var area = $("ov-pull-area"), ptr = $("ptr-wrap"), ptrText = $("ptr-text");
    var startY = 0, pulling = false, pullDist = 0;
    area.addEventListener("touchstart", function (e) {
      var top = window.scrollY || document.documentElement.scrollTop || 0;
      if (state.screen !== "overview" || top > 2 || state.loadingOverview) return;
      startY = e.touches[0].clientY; pulling = true; pullDist = 0;
    }, { passive: true });
    area.addEventListener("touchmove", function (e) {
      if (!pulling) return;
      var dy = e.touches[0].clientY - startY;
      if (dy <= 0) { pullDist = 0; area.style.transform = ""; ptr.style.height = "0px"; ptr.classList.remove("visible"); return; }
      pullDist = Math.min(84, dy * 0.5); area.style.transform = "translateY(" + pullDist + "px)";
      ptr.style.height = Math.min(44, pullDist) + "px"; ptr.classList.add("visible");
      ptrText.textContent = pullDist >= 56 ? "松手刷新" : "下拉刷新";
    }, { passive: true });
    function endPull() {
      if (!pulling) return;
      pulling = false; area.style.transition = "transform 200ms cubic-bezier(.22,.61,.36,1)"; area.style.transform = "";
      setTimeout(function () { area.style.transition = ""; }, 210);
      if (pullDist >= 56) {
        vibrate(8); ptr.style.height = "38px"; ptr.classList.add("refreshing"); ptrText.textContent = "正在刷新";
        refreshOverview(false).finally(function () { ptr.classList.remove("refreshing", "visible"); ptr.style.height = "0px"; });
      } else { ptr.classList.remove("visible"); ptr.style.height = "0px"; }
    }
    area.addEventListener("touchend", endPull); area.addEventListener("touchcancel", endPull);
  }

  /* ==================== 3. 节点详情页 ==================== */
  function openDetail(uuid) { state.detailUuid = uuid; navigateTo("detail"); renderDetail(); refreshDetailData(true); }

  function refreshDetailData(includeHistory) {
    var uuid = state.detailUuid; if (!uuid) return;
    var btn = $("btn-dt-refresh"); btn.classList.add("spinning");
    var pRec = apiRequest("GET", "/api/recent/" + encodeURIComponent(uuid)).then(function (r) {
      var arr = r && Array.isArray(r.data) ? r.data : []; state.recentByUuid[uuid] = arr.length ? arr[arr.length - 1] : null;
    }).catch(function () {});
    var pPing = apiRequest("GET", "/api/records/ping?uuid=" + encodeURIComponent(uuid) + "&hours=1")
      .then(function (r) { state.pingByUuid[uuid] = r; }).catch(function () {});
    var pLoad = includeHistory
      ? apiRequest("GET", "/api/records/load?uuid=" + encodeURIComponent(uuid) + "&load_type=" + state.detailLoadType + "&hours=" + state.detailHours)
        .then(function (r) { state.detailLoadRecords = r && r.data && Array.isArray(r.data.records) ? r.data.records : []; })
        .catch(function () { state.detailLoadRecords = []; })
      : Promise.resolve();
    return Promise.all([pRec, pPing, pLoad]).then(function () {
      if (state.screen === "detail" && state.detailUuid === uuid) renderDetail();
    }).finally(function () { setTimeout(function () { btn.classList.remove("spinning"); }, 720); });
  }

  function buildResRow(label, used, total, pct, baseColor) {
    return '<div class="res-item"><div class="res-head"><span class="res-label">' + esc(label) + '</span>' +
      '<span class="res-meta tabular-nums">' + esc(formatBytes(used)) + ' / ' + esc(formatBytes(total)) + '<strong>' + esc(formatPct(pct)) + '</strong></span></div>' +
      '<div class="prog-track"><div class="prog-fill" style="width:' + pct.toFixed(1) + '%;background:' + barColor(pct, baseColor) + '"></div></div></div>';
  }
  function buildSegBtn(kind, val, label, active) {
    return '<button type="button" class="seg-btn' + (active ? " active" : "") + '" data-' + kind + '="' + esc(val) + '">' + esc(label) + '</button>';
  }

  function renderDetail() {
    var node = null;
    for (var i = 0; i < state.nodes.length; i++) { if (state.nodes[i].uuid === state.detailUuid) { node = state.nodes[i]; break; } }
    if (!node) return;
    var rec = state.recentByUuid[node.uuid], pingPayload = state.pingByUuid[node.uuid], online = isNodeOnline(rec);
    $("dt-title").textContent = (node.region ? node.region + " " : "") + node.name;
    $("dt-subtitle").textContent = online ? ("已在线 " + formatUptime(rec.uptime)) : "当前离线";

    var downS = splitSpeed(online && rec && rec.network ? rec.network.down : 0);
    var upS = splitSpeed(online && rec && rec.network ? rec.network.up : 0);
    var relUpdate = (online && rec && rec.updated_at) ? formatRelative(rec.updated_at) : "无实时心跳";
    var cpuPct = online ? getCpuPct(rec) : 0, ringR = 50, ringC = 2 * Math.PI * ringR, ringOffset = ringC * (1 - cpuPct / 100);
    var loadStr = (online && rec && rec.load) ? [rec.load.load1, rec.load.load5, rec.load.load15].map(function (v) { return (Number(v) || 0).toFixed(2); }).join(" / ") : "—";
    var procStr = (online && rec && rec.process != null) ? String(rec.process) : "—";
    var connStr = (online && rec && rec.connections) ? ("TCP " + (rec.connections.tcp || 0) + " · UDP " + (rec.connections.udp || 0)) : "—";

    var memTotal = (rec && rec.ram && rec.ram.total) ? rec.ram.total : (node.mem_total || 0), memUsed = (online && rec && rec.ram) ? (rec.ram.used || 0) : 0;
    var diskTotal = (rec && rec.disk && rec.disk.total) ? rec.disk.total : (node.disk_total || 0), diskUsed = (online && rec && rec.disk) ? (rec.disk.used || 0) : 0;
    var swapTotal = (rec && rec.swap && rec.swap.total) ? rec.swap.total : (node.swap_total || 0), swapUsed = (online && rec && rec.swap) ? (rec.swap.used || 0) : 0;
    var resHtml = buildResRow("内存", memUsed, memTotal, memTotal > 0 ? Math.min(100, (memUsed / memTotal) * 100) : 0, "var(--violet)") +
      buildResRow("磁盘", diskUsed, diskTotal, diskTotal > 0 ? Math.min(100, (diskUsed / diskTotal) * 100) : 0, "var(--blue)") +
      (swapTotal > 0 ? buildResRow("交换", swapUsed, swapTotal, Math.min(100, (swapUsed / swapTotal) * 100), "var(--amber)") : "");

    var pingRowsHtml = summarizeCarriers(pingPayload).rows.map(function (row) {
      var has = row.avg !== null, dotPct = has ? Math.max(4, Math.min(96, (row.avg / 320) * 100)) : 50;
      return '<tr><td>' + esc(row.label) + '</td><td class="tabular-nums">' + (has ? row.avg + 'ms' : '—') + '</td>' +
        '<td class="tabular-nums">' + (row.min !== null ? row.min + 'ms' : '—') + '</td><td class="tabular-nums">' + (row.max !== null ? row.max + 'ms' : '—') + '</td>' +
        '<td class="tabular-nums">' + (row.loss !== null ? row.loss.toFixed(1) + '%' : '—') + '</td><td><div class="qbar-wrap"><div class="qbar">' +
        (has ? '<span class="qbar-dot" style="left:' + dotPct.toFixed(1) + '%"></span>' : '') + '</div></div></td></tr>';
    }).join("");

    var daysLeft = calcDaysLeft(node.expired_at);
    var expStr = node.expired_at ? node.expired_at.slice(0, 10) + (daysLeft !== null ? (" (剩 " + daysLeft + " 天)") : "") : "—";
    var priceStr = Number(node.price) > 0 ? ((node.currency || "$") + node.price + "/" + formatCycle(node.billing_cycle)) : "免费 / 未设置";
    var sysHtml = [
      ["系统", node.os || "—"], ["内核", node.kernel_version || "—"], ["架构", node.arch || "—"],
      ["虚拟化", node.virtualization ? String(node.virtualization).toUpperCase() : "—"], ["CPU 型号", node.cpu_name || "—"],
      ["核心数", (node.cpu_cores || 1) + " 核" + (node.cpu_physical_cores ? (" (" + node.cpu_physical_cores + " 物理)") : "")],
      ["内存", formatBytes(node.mem_total || 0)], ["磁盘", formatBytes(node.disk_total || 0)], ["分组", node.group || "默认"],
      ["标签", node.tags || "无"], ["到期", expStr], ["价格", priceStr], ["自动续费", node.auto_renewal ? "开启" : "关闭"]
    ].map(function (kv) { return '<div class="sys-item"><div class="sys-k">' + esc(kv[0]) + '</div><div class="sys-v">' + esc(kv[1]) + '</div></div>'; }).join("");

    var isAdmin = !state.config.guestMode && (isMockMode() || (state.user && state.user.logged_in));
    var adminHtml = isAdmin ? '<div class="glass detail-card"><h2 class="section-title">管理入口</h2><div class="admin-grid">' +
      '<button type="button" class="admin-btn pressable" data-admin="edit">编辑节点</button><button type="button" class="admin-btn pressable" data-admin="cmd">远程命令</button>' +
      '<button type="button" class="admin-btn pressable" data-admin="audit">审计日志</button></div></div>' : "";

    $("dt-body").innerHTML =
      '<div class="glass detail-card"><div class="dt-speed-row">' +
        '<div class="dt-speed-box"><div class="dt-speed-label">下行速率</div><div class="dt-speed-val rate-down tabular-nums">↓ ' + esc(downS.num) + ' <span class="unit">' + esc(downS.unit) + '</span></div></div>' +
        '<div class="dt-speed-box"><div class="dt-speed-label">上行速率</div><div class="dt-speed-val rate-up tabular-nums">↑ ' + esc(upS.num) + ' <span class="unit">' + esc(upS.unit) + '</span></div></div>' +
      '</div><div class="dt-status-meta"><span class="' + (online ? "pulse-dot" : "offline-dot") + '"></span><span class="tabular-nums">' +
        (online ? ("已在线 " + formatUptime(rec.uptime) + " · 更新 " + relUpdate) : "节点离线 · " + relUpdate) + '</span></div></div>' +
      '<div class="glass detail-card"><div class="cpu-card-inner"><div class="cpu-ring-wrap"><svg class="cpu-ring-svg" viewBox="0 0 120 120">' +
        '<defs><linearGradient id="cpuGrad" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#38E1FF"/><stop offset="100%" stop-color="#A78BFA"/></linearGradient></defs>' +
        '<circle cx="60" cy="60" r="' + ringR + '" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="10"/>' +
        '<circle cx="60" cy="60" r="' + ringR + '" fill="none" stroke="url(#cpuGrad)" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + ringC.toFixed(2) + '" stroke-dashoffset="' + ringOffset.toFixed(2) + '" transform="rotate(-90 60 60)"/></svg>' +
        '<div class="cpu-ring-center"><span class="cpu-ring-pct tabular-nums">' + esc(formatPct(cpuPct)) + '</span><span class="cpu-ring-lbl">CPU</span></div></div>' +
        '<div class="cpu-stats"><div class="cpu-stat-row"><span class="cpu-stat-k">负载</span><span class="cpu-stat-v tabular-nums">' + esc(loadStr) + '</span></div>' +
        '<div class="cpu-stat-row"><span class="cpu-stat-k">进程</span><span class="cpu-stat-v tabular-nums">' + esc(procStr) + '</span></div>' +
        '<div class="cpu-stat-row"><span class="cpu-stat-k">连接</span><span class="cpu-stat-v tabular-nums">' + esc(connStr) + '</span></div></div></div></div>' +
      '<div class="glass detail-card"><h2 class="section-title">资源使用</h2><div class="res-list">' + resHtml + '</div></div>' +
      '<div class="glass detail-card"><div class="chart-controls"><div class="seg-group" id="seg-hours">' +
        buildSegBtn("hours", 6, "6h", state.detailHours === 6) + buildSegBtn("hours", 24, "24h", state.detailHours === 24) + buildSegBtn("hours", 168, "7d", state.detailHours === 168) +
        '</div><div class="seg-group" id="seg-metric">' +
        buildSegBtn("metric", "cpu", "CPU", state.detailLoadType === "cpu") + buildSegBtn("metric", "load", "负载", state.detailLoadType === "load") + buildSegBtn("metric", "ram", "内存", state.detailLoadType === "ram") +
        '</div></div><div id="dt-chart-box"></div></div>' +
      '<div class="glass detail-card"><h2 class="section-title">三网延迟（近 1 小时）</h2><table class="ping-table"><thead><tr><th>线路</th><th>平均</th><th>最低</th><th>最高</th><th>丢包</th><th>质量</th></tr></thead><tbody>' + pingRowsHtml + '</tbody></table></div>' +
      '<div class="glass detail-card"><h2 class="section-title">系统信息</h2><div class="sys-grid">' + sysHtml + '</div></div>' + adminHtml;

    renderHistoryChart(node);
    bindDetailControls();
  }

  function renderHistoryChart(node) {
    var box = $("dt-chart-box"); if (!box) return;
    var recs = state.detailLoadRecords || [];
    if (!recs.length) { box.innerHTML = '<div class="chart-stage" style="display:flex;align-items:center;justify-content:center;color:var(--text-3)">暂无历史采样数据</div>'; return; }
    var type = state.detailLoadType;
    var points = recs.map(function (r) {
      var v = type === "cpu" ? (Number(r.cpu) || 0) : (type === "load" ? (Number(r.load != null ? r.load : r.load1) || 0)
        : (r.ram_percent != null ? Number(r.ram_percent) : (node.mem_total ? ((Number(r.ram) || 0) / node.mem_total) * 100 : 0)));
      return { time: r.time, val: Math.max(0, v) };
    });
    var W = Math.max(280, Math.round(box.clientWidth || 320)), H = 170, padL = 6, padR = 6, padT = 18, padB = 12;
    var plotW = W - padL - padR, plotH = H - padT - padB, vals = points.map(function (p) { return p.val; });
    var minV = type === "load" ? 0 : Math.min(0, Math.min.apply(null, vals)), rawMax = Math.max.apply(null, vals);
    var maxV = type === "load" ? Math.max(0.5, rawMax * 1.15) : Math.max(10, Math.min(100, rawMax * 1.15));
    if (maxV <= minV) maxV = minV + 1;

    var coords = points.map(function (p, i) {
      return { x: points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW, y: padT + (1 - (p.val - minV) / (maxV - minV)) * plotH, val: p.val, time: p.time };
    });
    var linePath = coords.map(function (c, i) { return (i === 0 ? "M" : "L") + c.x.toFixed(1) + "," + c.y.toFixed(1); }).join(" ");
    var baseY = padT + plotH, areaPath = linePath + " L" + coords[coords.length - 1].x.toFixed(1) + "," + baseY + " L" + coords[0].x.toFixed(1) + "," + baseY + " Z";
    var color = type === "cpu" ? "#38E1FF" : (type === "ram" ? "#A78BFA" : "#34D399");
    var first = coords[0], last = coords[coords.length - 1];
    var fmtVal = function (v) { return type === "load" ? v.toFixed(2) : (v.toFixed(1) + "%"); };

    box.innerHTML =
      '<div class="chart-stage" id="chart-stage"><svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '">' +
        '<defs><linearGradient id="histArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="' + color + '" stop-opacity="0.32"/><stop offset="100%" stop-color="' + color + '" stop-opacity="0.0"/></linearGradient></defs>' +
        '<line x1="' + padL + '" y1="' + baseY + '" x2="' + (W - padR) + '" y2="' + baseY + '" stroke="rgba(255,255,255,.1)" stroke-width="1"/>' +
        '<path d="' + areaPath + '" fill="url(#histArea)"/><path d="' + linePath + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle cx="' + first.x.toFixed(1) + '" cy="' + first.y.toFixed(1) + '" r="3.2" fill="' + color + '"/><circle cx="' + last.x.toFixed(1) + '" cy="' + last.y.toFixed(1) + '" r="3.2" fill="' + color + '"/>' +
        '<line id="chart-hairline" class="hidden" x1="0" y1="' + padT + '" x2="0" y2="' + baseY + '" stroke="rgba(255,255,255,.4)" stroke-width="1" stroke-dasharray="3 3"/>' +
        '<circle id="chart-dot" class="hidden" cx="0" cy="0" r="4.5" fill="#FFFFFF" stroke="' + color + '" stroke-width="2"/></svg>' +
        '<div id="chart-tooltip" class="chart-tooltip hidden tabular-nums"></div></div>' +
      '<div class="chart-summary tabular-nums"><span>起点 ' + esc(formatClock(Date.parse(first.time), false)) + '</span><span>峰值 ' + esc(fmtVal(rawMax)) + ' · 最新 ' + esc(fmtVal(last.val)) + '</span></div>';

    var stage = $("chart-stage"), hairline = $("chart-hairline"), dot = $("chart-dot"), tooltip = $("chart-tooltip");
    function updateScrub(clientX) {
      var rect = stage.getBoundingClientRect(); if (!rect.width) return;
      var pt = coords[Math.round(Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * (coords.length - 1))];
      if (!pt) return;
      hairline.setAttribute("x1", pt.x.toFixed(1)); hairline.setAttribute("x2", pt.x.toFixed(1)); hairline.classList.remove("hidden");
      dot.setAttribute("cx", pt.x.toFixed(1)); dot.setAttribute("cy", pt.y.toFixed(1)); dot.classList.remove("hidden");
      tooltip.style.left = Math.max(16, Math.min(84, (pt.x / W) * 100)) + "%";
      tooltip.innerHTML = '<span class="tt-time">' + esc(formatClock(Date.parse(pt.time), false)) + '</span><strong>' + esc(fmtVal(pt.val)) + '</strong>';
      tooltip.classList.remove("hidden");
    }
    function hideScrub() { hairline.classList.add("hidden"); dot.classList.add("hidden"); tooltip.classList.add("hidden"); }
    stage.addEventListener("touchstart", function (e) { updateScrub(e.touches[0].clientX); }, { passive: true });
    stage.addEventListener("touchmove", function (e) { updateScrub(e.touches[0].clientX); }, { passive: true });
    stage.addEventListener("mousemove", function (e) { updateScrub(e.clientX); });
    stage.addEventListener("mouseleave", hideScrub);
    stage.addEventListener("touchend", function () { setTimeout(hideScrub, 1400); });
  }

  function bindDetailControls() {
    var hBtns = $("seg-hours") ? $("seg-hours").querySelectorAll("[data-hours]") : [];
    for (var i = 0; i < hBtns.length; i++) hBtns[i].addEventListener("click", function () {
      var h = Number(this.getAttribute("data-hours")); if (h === state.detailHours) return;
      vibrate(8); state.detailHours = h; refreshDetailData(true);
    });
    var mBtns = $("seg-metric") ? $("seg-metric").querySelectorAll("[data-metric]") : [];
    for (var j = 0; j < mBtns.length; j++) mBtns[j].addEventListener("click", function () {
      var m = this.getAttribute("data-metric"); if (m === state.detailLoadType) return;
      vibrate(8); state.detailLoadType = m; refreshDetailData(true);
    });
    var aBtns = $("dt-body").querySelectorAll("[data-admin]");
    for (var k = 0; k < aBtns.length; k++) aBtns[k].addEventListener("click", function () { vibrate(8); showToast("管理功能在 2.1 版本提供"); });
  }

  /* ==================== 4. 设置页 ==================== */
  function renderSettings() {
    var sec = Number(state.config.refreshSec);
    var pillsHtml = [[5,"5s"],[10,"10s"],[30,"30s"],[0,"手动"]].map(function (it) {
      return '<button type="button" class="seg-btn' + (sec === it[0] ? " active" : "") + '" data-interval="' + it[0] + '">' + it[1] + '</button>';
    }).join("");
    var accountText = state.config.guestMode ? "公开浏览模式" : (state.config.username || "管理员");

    $("st-body").innerHTML =
      '<div class="glass settings-group">' +
        '<button type="button" id="st-row-server" class="settings-row pressable"><div><div class="settings-row-title">服务器</div><div class="settings-row-sub">' + esc(state.config.host || "未设置") + '</div></div><span class="settings-action-txt">编辑</span></button>' +
        '<div class="settings-row"><div><div class="settings-row-title">账号</div><div class="settings-row-sub">' + esc(accountText) + '</div></div><button type="button" id="st-btn-logout" class="settings-action-txt danger pressable">退出登录</button></div>' +
      '</div><div class="glass settings-group">' +
        '<div class="settings-row"><div><div class="settings-row-title">刷新间隔</div><div class="settings-row-sub">自动拉取实时数据频率</div></div><div class="seg-group">' + pillsHtml + '</div></div>' +
        '<button type="button" id="st-row-theme" class="settings-row pressable"><div><div class="settings-row-title">外观主题</div><div class="settings-row-sub">极光玻璃深色</div></div><span class="settings-theme-val"><span>深色</span><span class="settings-chevron" aria-hidden="true">›</span></span></button>' +
      '</div><div class="glass settings-group">' +
        '<button type="button" id="st-btn-reconnect" class="settings-row pressable"><span class="settings-row-title">重新连接</span><span class="settings-action-txt">前往</span></button>' +
        '<button type="button" id="st-btn-clear" class="settings-row pressable"><span class="settings-row-title" style="color:var(--rose)">清空本地数据</span><span class="settings-action-txt danger">重置</span></button>' +
      '</div><div class="settings-footer"><div>版本 2.0.0 (build 1)</div><div>数据来自你的 Komari 面板，不经任何第三方</div></div>';

    $("st-row-server").addEventListener("click", goReconnect);
    $("st-row-theme").addEventListener("click", function () { vibrate(8); showToast("当前仅提供深色主题"); });
    $("st-btn-reconnect").addEventListener("click", goReconnect);
    $("st-btn-logout").addEventListener("click", function () {
      vibrate(8); saveConfig({ token: "", guestMode: false }); state.user = null; goReconnect(); showToast("已退出当前账号");
    });
    var iBtns = $("st-body").querySelectorAll("[data-interval]");
    for (var i = 0; i < iBtns.length; i++) iBtns[i].addEventListener("click", function () {
      vibrate(8); var v = Number(this.getAttribute("data-interval")); saveConfig({ refreshSec: v });
      renderSettings(); showToast(v > 0 ? ("已设为每 " + v + " 秒刷新") : "已设为手动刷新");
    });
    $("st-btn-clear").addEventListener("click", function () {
      vibrate(8);
      openConfirm("清空本地数据", "将清除保存的服务器地址、登录凭证与离线缓存，确定继续吗？", "确认清空", function () {
        saveConfig({ host: "", username: "", token: "", refreshSec: 5, guestMode: false, lastPayload: null });
        state.nodes = []; state.recentByUuid = {}; state.pingByUuid = {}; state.user = null;
        $("input-host").value = ""; $("input-user").value = ""; $("input-pass").value = ""; $("input-tfa").value = "";
        navigateTo("login"); showToast("已清空本地数据");
      });
    });
  }

  function goReconnect() {
    vibrate(8); $("input-host").value = state.config.host || ""; $("input-user").value = state.config.username || "";
    $("input-pass").value = ""; clearLoginError(); navigateTo("login");
  }

  /* ==================== 启动入口 ==================== */
  function bindGlobalEvents() {
    $("btn-ov-refresh").addEventListener("click", function () { vibrate(8); refreshOverview(false); });
    $("btn-ov-settings").addEventListener("click", function () { vibrate(8); renderSettings(); navigateTo("settings"); });
    $("btn-dt-back").addEventListener("click", function () { vibrate(8); navigateTo("overview"); });
    $("btn-dt-refresh").addEventListener("click", function () { vibrate(8); refreshDetailData(true); });
    $("btn-st-back").addEventListener("click", function () { vibrate(8); navigateTo("overview"); });
    $("btn-drawer-close").addEventListener("click", closeDrawer);
    $("share-drawer").addEventListener("click", function (e) { if (e.target === this) closeDrawer(); });
    $("btn-confirm-cancel").addEventListener("click", closeConfirm);
    $("confirm-modal").addEventListener("click", function (e) { if (e.target === this) closeConfirm(); });
    $("btn-confirm-ok").addEventListener("click", function () { var cb = state.confirmCallback; closeConfirm(); if (typeof cb === "function") cb(); });
  }

  function init() {
    initLoginEvents(); initPullToRefresh(); bindGlobalEvents();
    loadConfig().then(function (loaded) {
      if (loaded) {
        if (loaded.host) state.config.host = loaded.host;
        if (loaded.username) state.config.username = loaded.username;
        if (loaded.token) state.config.token = loaded.token;
        if (loaded.refreshSec !== undefined) state.config.refreshSec = Number(loaded.refreshSec);
        if (loaded.guestMode !== undefined) state.config.guestMode = Boolean(loaded.guestMode);
        if (loaded.lastPayload) state.config.lastPayload = loaded.lastPayload;
      }
      if (isMockMode()) {
        if (!state.config.host) state.config.host = "https://komari.mock";
        if (!state.config.username) state.config.username = "admin";
        state.animateCards = true; navigateTo("overview"); refreshOverview(true); return;
      }
      if (state.config.host && (state.config.token || state.config.guestMode)) {
        state.animateCards = true; navigateTo("overview"); refreshOverview(true);
      } else {
        if (state.config.host) $("input-host").value = state.config.host;
        if (state.config.username) $("input-user").value = state.config.username;
        navigateTo("login");
      }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
