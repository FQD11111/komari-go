(function () {
  var CPU_SERIES = [
    0.33, 0.12, 0.44, 0.18, 0.34, 0.16, 0.30, 0.16, 0.33, 0.32,
    0.38, 0.14, 0.34, 0.18, 0.32, 0.11, 0.29, 0.27, 0.34, 0.16,
    0.36, 0.18, 0.35, 0.18, 0.41, 0.11, 0.32, 0.19, 0.35, 0.14,
    41.96, 1.90, 0.27, 3.56, 2.21, 4.26, 1.73, 4.42, 6.75, 5.51,
    2.85, 1.71, 4.41, 2.95, 0.50, 0.97, 1.21
  ];

  function isoAgo(sec) {
    return new Date(Date.now() - sec * 1000).toISOString();
  }

  var NODES = [
    {
      uuid: "b602c9c4-e5ea-4968-ab57-ea5e5671dfa4",
      name: "QQGN洛杉矶100M无限",
      cpu_name: "AMD EPYC 7B13 64-Core Processor",
      virtualization: "kvm",
      arch: "amd64",
      cpu_cores: 1,
      cpu_physical_cores: 1,
      os: "Debian GNU/Linux 11 (bullseye)",
      kernel_version: "5.10.0-32-cloud-amd64",
      region: "🇺🇸",
      mem_total: 1026514944,
      swap_total: 0,
      disk_total: 31660144640,
      price: 12.99,
      billing_cycle: 365,
      auto_renewal: false,
      currency: "$",
      expired_at: "2027-11-06T00:00:00Z",
      group: "美西",
      tags: "BGP,无限流量",
      hidden: false,
      traffic_limit: 0,
      traffic_limit_type: "max"
    },
    {
      uuid: "3829b361-035c-45ce-95d4-b79de32db6de",
      name: "CC洛杉矶1000M 3T",
      cpu_name: "Intel(R) Xeon(R) CPU E5-2690 v2 @ 3.00GHz",
      virtualization: "kvm",
      arch: "amd64",
      cpu_cores: 2,
      cpu_physical_cores: 2,
      os: "Debian GNU/Linux 12 (bookworm)",
      kernel_version: "6.1.0-31-amd64",
      region: "🇺🇸",
      mem_total: 1007104000,
      swap_total: 1073737728,
      disk_total: 52722143232,
      price: 10.24,
      billing_cycle: 365,
      auto_renewal: true,
      currency: "$",
      expired_at: "2026-12-11T00:00:00Z",
      group: "美西",
      tags: "CN2,大盘鸡",
      hidden: false,
      traffic_limit: 3298534883328,
      traffic_limit_type: "sum"
    },
    {
      uuid: "c1e402fc-d618-48bf-8aff-8701bc3aecf8",
      name: "NC纽伦堡1000M 无限",
      cpu_name: "QEMU Virtual CPU version 2.5+",
      virtualization: "kvm",
      arch: "amd64",
      cpu_cores: 1,
      cpu_physical_cores: 1,
      os: "Debian GNU/Linux 11 (bullseye)",
      kernel_version: "5.10.0-33-amd64",
      region: "🇩🇪",
      mem_total: 1011388416,
      swap_total: 0,
      disk_total: 31554228224,
      price: 0.99,
      billing_cycle: 30,
      auto_renewal: false,
      currency: "€",
      expired_at: "2027-08-22T00:00:00Z",
      group: "欧洲",
      tags: "G口,免备案",
      hidden: false,
      traffic_limit: 0,
      traffic_limit_type: "max"
    },
    {
      uuid: "d0a4df21-4989-4a9e-927a-94c2398e532a",
      name: "DO洛杉矶 5M无限流量",
      cpu_name: "Intel Core Processor (Broadwell, IBRS)",
      virtualization: "kvm",
      arch: "amd64",
      cpu_cores: 1,
      cpu_physical_cores: 1,
      os: "Debian GNU/Linux 12 (bookworm)",
      kernel_version: "6.1.0-31-amd64",
      region: "🇺🇸",
      mem_total: 982192128,
      swap_total: 1073737728,
      disk_total: 10462990336,
      price: 19.9,
      billing_cycle: 365,
      auto_renewal: false,
      currency: "$",
      expired_at: "2027-12-03T00:00:00Z",
      group: "美西",
      tags: "备用",
      hidden: false,
      traffic_limit: 0,
      traffic_limit_type: "max"
    }
  ];

  var RECENT_MAP = {
    "b602c9c4-e5ea-4968-ab57-ea5e5671dfa4": function () {
      return [
        {
          uuid: "b602c9c4-e5ea-4968-ab57-ea5e5671dfa4",
          cpu: { usage: 0.2512562816385371 },
          ram: { total: 1026514944, used: 165064704 },
          swap: { total: 0, used: 0 },
          load: { load1: 0.02, load5: 0.05, load15: 0.04 },
          disk: { total: 31660144640, used: 5534779392 },
          network: { up: 368540, down: 1260420, totalUp: 22264556317, totalDown: 23257273753 },
          connections: { tcp: 30, udp: 8 },
          uptime: 310848,
          process: 67,
          message: "",
          updated_at: isoAgo(2)
        }
      ];
    },
    "3829b361-035c-45ce-95d4-b79de32db6de": function () {
      return [
        {
          uuid: "3829b361-035c-45ce-95d4-b79de32db6de",
          cpu: { usage: 0.428 },
          ram: { total: 1007104000, used: 684830720 },
          swap: { total: 1073737728, used: 188743680 },
          load: { load1: 0.64, load5: 0.58, load15: 0.49 },
          disk: { total: 52722143232, used: 22670521589 },
          network: { up: 1120500, down: 8940200, totalUp: 892104829100, totalDown: 1152910421000 },
          connections: { tcp: 118, udp: 24 },
          uptime: 1429120,
          process: 112,
          message: "",
          updated_at: isoAgo(3)
        }
      ];
    },
    "c1e402fc-d618-48bf-8aff-8701bc3aecf8": function () {
      return [
        {
          uuid: "c1e402fc-d618-48bf-8aff-8701bc3aecf8",
          cpu: { usage: 0.874 },
          ram: { total: 1011388416, used: 485466439 },
          swap: { total: 0, used: 0 },
          load: { load1: 1.42, load5: 1.18, load15: 0.96 },
          disk: { total: 31554228224, used: 27767720837 },
          network: { up: 418900, down: 2790100, totalUp: 41205018240, totalDown: 64812941020 },
          connections: { tcp: 84, udp: 15 },
          uptime: 622080,
          process: 94,
          message: "",
          updated_at: isoAgo(1)
        }
      ];
    },
    "d0a4df21-4989-4a9e-927a-94c2398e532a": function () {
      return [];
    }
  };

  var PING_MAP = {
    "b602c9c4-e5ea-4968-ab57-ea5e5671dfa4": {
      count: 240,
      basic_info: [{ client: "b602c9c4-e5ea-4968-ab57-ea5e5671dfa4", loss: 8.75, min: 138, max: 304 }],
      tasks: [
        { id: 4, name: "浙江电信", avg: 156, min: 138, max: 191, loss: 13.33, total: 60, type: "tcp" },
        { id: 3, name: "浙江联通", avg: 198, min: 186, max: 229, loss: 6.67, total: 60, type: "tcp" },
        { id: 2, name: "浙江移动", avg: 201, min: 185, max: 304, loss: 5, total: 60, type: "tcp" },
        { id: 1, name: "宁波移动", avg: 203, min: 189, max: 220, loss: 10, total: 60, type: "tcp" }
      ],
      records: [
        { task_id: 4, time: "2026-12-06T01:12:00Z", value: 150 },
        { task_id: 3, time: "2026-12-06T01:12:00Z", value: 186 },
        { task_id: 2, time: "2026-12-06T01:12:00Z", value: 209 },
        { task_id: 1, time: "2026-12-06T01:12:00Z", value: 203 }
      ]
    },
    "3829b361-035c-45ce-95d4-b79de32db6de": {
      count: 180,
      basic_info: [{ client: "3829b361-035c-45ce-95d4-b79de32db6de", loss: 0.4, min: 18, max: 34 }],
      tasks: [
        { id: 4, name: "浙江电信", avg: 21, min: 18, max: 29, loss: 0, total: 60, type: "tcp" },
        { id: 3, name: "浙江联通", avg: 25, min: 22, max: 31, loss: 0, total: 60, type: "tcp" },
        { id: 2, name: "浙江移动", avg: 28, min: 24, max: 34, loss: 1.2, total: 60, type: "tcp" }
      ],
      records: []
    },
    "c1e402fc-d618-48bf-8aff-8701bc3aecf8": {
      count: 180,
      basic_info: [{ client: "c1e402fc-d618-48bf-8aff-8701bc3aecf8", loss: 1.6, min: 74, max: 132 }],
      tasks: [
        { id: 4, name: "浙江电信", avg: 84, min: 76, max: 112, loss: 1.5, total: 60, type: "tcp" },
        { id: 3, name: "浙江联通", avg: 78, min: 74, max: 98, loss: 0.8, total: 60, type: "tcp" },
        { id: 2, name: "浙江移动", avg: 96, min: 85, max: 132, loss: 2.5, total: 60, type: "tcp" }
      ],
      records: []
    },
    "d0a4df21-4989-4a9e-927a-94c2398e532a": {
      count: 0,
      basic_info: [],
      tasks: [],
      records: []
    }
  };

  function buildLoadRecords(uuid, loadType, hours) {
    var seedOffset = uuid.charCodeAt(0) % 7;
    var count = CPU_SERIES.length;
    var stepSec = Math.round((hours * 3600) / count);
    var records = [];
    for (var i = 0; i < count; i++) {
      var base = CPU_SERIES[(i + seedOffset) % count];
      var t = isoAgo((count - i) * stepSec);
      var item = { client: uuid, time: t };
      if (loadType === "cpu") {
        var factor = uuid.indexOf("c1e4") === 0 ? 1.8 : (uuid.indexOf("3829") === 0 ? 1.2 : 1);
        item.cpu = Number(Math.min(98, base * factor + (hours === 168 ? 4 : 0)).toFixed(2));
      } else if (loadType === "load") {
        item.load = Number(((base / 28) + 0.04 + (i % 5) * 0.03).toFixed(2));
      } else {
        var ramBase = uuid.indexOf("3829") === 0 ? 66 : (uuid.indexOf("c1e4") === 0 ? 48 : 16);
        item.ram_percent = Number(Math.min(95, ramBase + Math.sin(i * 0.35) * 4.5).toFixed(2));
      }
      records.push(item);
    }
    return {
      status: "success",
      message: "",
      data: {
        count: records.length,
        load_type: loadType,
        records: records
      }
    };
  }

  window.__MOCK_DATA__ = {
    public: {
      status: "success",
      message: "",
      data: {
        sitename: "Komari",
        description: "A simple server monitor tool.",
        private_site: false,
        record_preserve_time: 24,
        ping_record_preserve_time: 24,
        theme: "Enhanced"
      }
    },
    me: {
      logged_in: true,
      username: "admin",
      "2fa_enabled": false
    },
    nodes: {
      status: "success",
      message: "",
      data: NODES
    },
    version: {
      status: "success",
      message: "",
      data: { version: "1.7.0", hash: "mock200" }
    }
  };

  window.__mockRequest = function (method, path, bodyStr) {
    return new Promise(function (resolve) {
      setTimeout(function () {
        var urlObj;
        try {
          urlObj = new URL(path, "https://mock.local");
        } catch (e) {
          resolve({ ok: false, status: 400, body: JSON.stringify({ status: "error", message: "Invalid path" }) });
          return;
        }
        var pathname = urlObj.pathname;
        var payload = null;

        if (pathname === "/api/login" && method === "POST") {
          var reqBody = {};
          try { reqBody = JSON.parse(bodyStr || "{}"); } catch (e) {}
          payload = {
            status: "success",
            message: "",
            data: { "set-cookie": { session_token: "mock-session-token" }, username: reqBody.username || "admin" }
          };
        } else if (pathname === "/api/me") {
          payload = window.__MOCK_DATA__.me;
        } else if (pathname === "/api/public") {
          payload = window.__MOCK_DATA__.public;
        } else if (pathname === "/api/version") {
          payload = window.__MOCK_DATA__.version;
        } else if (pathname === "/api/nodes") {
          payload = window.__MOCK_DATA__.nodes;
        } else if (pathname.indexOf("/api/recent/") === 0) {
          var uuid = pathname.slice("/api/recent/".length);
          var fn = RECENT_MAP[uuid];
          payload = { status: "success", message: "", data: fn ? fn() : [] };
        } else if (pathname === "/api/records/load") {
          var lUuid = urlObj.searchParams.get("uuid") || NODES[0].uuid;
          var loadType = urlObj.searchParams.get("load_type") || "cpu";
          var hours = Number(urlObj.searchParams.get("hours") || 6);
          payload = buildLoadRecords(lUuid, loadType, hours);
        } else if (pathname === "/api/records/ping") {
          var pUuid = urlObj.searchParams.get("uuid") || NODES[0].uuid;
          payload = { status: "success", message: "", data: PING_MAP[pUuid] || { count: 0, basic_info: [], tasks: [], records: [] } };
        } else {
          payload = { status: "error", message: "Mock endpoint not found" };
        }

        resolve({
          ok: true,
          status: 200,
          body: JSON.stringify(payload)
        });
      }, 45);
    });
  };
})();
