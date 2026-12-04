// node src/Features/plugins/services/createPluginBridge.test.mjs
import assert from "node:assert/strict";

import createPluginBridge from "./createPluginBridge.js";

const ORIGIN = "https://plugin.example";

function setup(grantedPermissions) {
  const sent = [];
  const bridge = createPluginBridge({
    origin: ORIGIN,
    grantedPermissions,
    getInit: () => ({ scope: { id: "s1" } }),
    handlers: {
      "context.get": () => ({ scope: { id: "s1" } }),
      "storage.get": ({ key }) => `value of ${key}`,
      "annotations.query": () => {
        throw new Error("boom");
      },
    },
    post: (m) => sent.push(m),
  });
  const call = (method, params, origin = ORIGIN) =>
    bridge.handleMessage({
      origin,
      data: { krto: 1, kind: "request", id: method, method, params },
    });
  return { bridge, sent, call };
}

// handshake: requested permissions limited to the granted ones
{
  const { sent, call } = setup(["scope:read", "storage"]);
  assert.equal(
    await call("handshake", { permissions: ["storage", "annotations:write"] }),
    true
  );
  assert.deepEqual(sent[0].result.permissions, ["storage"]);
  assert.equal(sent[0].result.apiVersion, "1");
  assert.deepEqual(sent[0].result.scope, { id: "s1" });

  await call("storage.get", { key: "project" });
  assert.equal(sent[1].result, "value of project");

  // granted by the org but NOT requested by the plugin: refused
  await call("context.get");
  assert.equal(sent[2].error.code, "PERMISSION_DENIED");
}

// nothing but the handshake before the handshake
{
  const { sent, call } = setup(["storage"]);
  await call("storage.get", { key: "project" });
  assert.equal(sent[0].error.code, "PERMISSION_DENIED");
}

// foreign origin and foreign messages are ignored, without any answer
{
  const { sent, call, bridge } = setup(["storage"]);
  assert.equal(await call("handshake", {}, "https://evil.example"), false);
  assert.equal(
    await bridge.handleMessage({ origin: ORIGIN, data: { hello: 1 } }),
    false
  );
  assert.equal(sent.length, 0);
}

// unknown method, handler error
{
  const { sent, call } = setup(["annotations:read"]);
  await call("handshake", { permissions: ["annotations:read"] });
  await call("db.dump");
  assert.equal(sent[1].error.code, "METHOD_NOT_FOUND");
  await call("annotations.query");
  assert.equal(sent[2].error.code, "HOST_ERROR");
  await call("toString");
  assert.equal(sent[3].error.code, "METHOD_NOT_FOUND");
}

console.log("createPluginBridge: ok");
