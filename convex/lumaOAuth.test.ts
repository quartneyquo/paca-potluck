/// <reference types="vite/client" />
import { beforeEach,afterEach,expect,it,vi } from "vitest";
import { convexTest } from "convex-test";
import limiter from "@convex-dev/rate-limiter/test";
import schema from "./schema";
import {api,internal} from "./_generated/api";
import {digest} from "../lib/luma";
const modules=import.meta.glob("./**/*.ts");
beforeEach(()=>{vi.stubEnv("CONVEX_SITE_URL","https://test.convex.site");vi.stubEnv("LUMA_ENCRYPTION_KEY","a".repeat(64));vi.stubEnv("PUBLIC_SITE_URL","https://paca-potluck.vercel.app");});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
async function fixture(){const t=convexTest(schema,modules);limiter.register(t);const user=await t.run(c=>c.db.insert("users",{name:"Host"}));const host=t.withIdentity({subject:user,issuer:"https://test.convex.site"});return {t,host,user};}
it.each([false, true])("binds host PKCE to the browser and account, branded callback %s",async(brandedCallback)=>{
 const {t,host,user}=await fixture();const binding="b".repeat(64);
 await expect(t.action(api.lumaOAuth.start,{bindingHash:await digest(binding)})).rejects.toThrow(/host/);
 const flow=await host.action(api.lumaOAuth.start,{brandedCallback,bindingHash:await digest(binding)});
 const url=new URL(flow.url);expect(url.origin).toBe("https://luma.com");expect(url.searchParams.get("code_challenge_method")).toBe("S256");expect(url.searchParams.get("client_id")).toBe("https://paca-potluck.vercel.app/api/luma/client");
 const callback = (brandedCallback ? "https://potluck.courtneyko.com" : "https://paca-potluck.vercel.app") + "/api/luma/connect";
 expect(url.searchParams.get("redirect_uri")).toBe(callback);
 await expect(t.action(api.lumaOAuth.finish,{brandedCallback,state:flow.state,binding:"c".repeat(64),code:"example-code"})).rejects.toThrow(/expired/);
 const provider=vi.fn(async()=>new Response(JSON.stringify({access_token:"test-access-token",refresh_token:"test-refresh-token",token_type:"Bearer",expires_in:3600})));vi.stubGlobal("fetch",provider);
 await t.action(api.lumaOAuth.finish,{brandedCallback,state:flow.state,binding,code:"example-code"});
 expect(provider).toHaveBeenCalledTimes(1);
 const sent=String((provider.mock.calls[0] as unknown as [string,RequestInit])[1].body);expect(new URLSearchParams(sent).get("redirect_uri")).toBe(callback);expect(sent).toContain("code_verifier=");expect(sent).toContain("resource=https%3A%2F%2Fmcp.luma.com");
 const account=await t.run(c=>c.db.query("lumaAccounts").first());expect(account?.owner).toBe(user);expect(account?.kind).toBe("oauth");expect(JSON.stringify(account)).not.toContain("test-access-token");expect(JSON.stringify(account)).not.toContain("test-refresh-token");
 await expect(t.action(api.lumaOAuth.finish,{brandedCallback,state:flow.state,binding,code:"example-code"})).rejects.toThrow(/expired/);
});
it("rejects expired authorizations without contacting Luma",async()=>{
 const {t,host}=await fixture();const binding="d".repeat(64);const flow=await host.action(api.lumaOAuth.start,{bindingHash:await digest(binding)});
 await t.run(async c=>{const f=(await c.db.query("lumaOAuthFlows").first())!;await c.db.patch("lumaOAuthFlows",f._id,{expires:0});});
 const provider=vi.fn();vi.stubGlobal("fetch",provider);
 await expect(t.action(api.lumaOAuth.finish,{state:flow.state,binding,code:"example-code"})).rejects.toThrow(/expired/);expect(provider).not.toHaveBeenCalled();
});
it("allows only one refresh and cannot restore tokens after disconnect",async()=>{
 const {t,host,user}=await fixture();const id=await t.mutation(internal.lumaOAuthData.store,{owner:user,encryptedKey:"cipher",encryptedRefresh:"refresh-cipher",expiresAt:1,fingerprint:"test"});
 expect(await t.mutation(internal.lumaOAuthData.reserveRefresh,{id,lease:"lease-a"})).toBe(true);expect(await t.mutation(internal.lumaOAuthData.reserveRefresh,{id,lease:"lease-b"})).toBe(false);
 await host.mutation(api.lumaAccounts.disconnect,{id});
 expect(await t.mutation(internal.lumaOAuthData.saveRefresh,{id,lease:"lease-a",encryptedKey:"new-cipher",expiresAt:999999})).toBe(false);
 expect((await t.run(c=>c.db.get("lumaAccounts",id)))?.encryptedRefresh).toBeUndefined();
});
it("polls OAuth events once per interval and stops after disconnect", async () => {
 const {t,host,user}=await fixture();
 const accountId=await t.mutation(internal.lumaOAuthData.store,{owner:user,encryptedKey:"cipher",expiresAt:Date.now()+3600000,fingerprint:"poll"});
 await host.mutation(internal.lumaData.connect,{slug:"e".repeat(32),accountId,details:{lumaId:"evt-poll",luma:"https://luma.com/poll",title:"Poll test",when:"2026-12-12T15:00",address:"",description:"",linkedCover:"",plus:false,hostName:"Host"}});
 await t.run(async c=>{const row=(await c.db.query("lumaConnections").first())!;await c.db.patch("lumaConnections",row._id,{nextPoll:1});});
 await t.mutation(internal.lumaData.poll,{});
 const first=await t.run(c=>c.db.query("lumaConnections").first());expect(first?.run).toBeTruthy();
 await t.mutation(internal.lumaData.poll,{});
 const second=await t.run(c=>c.db.query("lumaConnections").first());expect(second?.run).toBe(first?.run);expect(second?.rerun).toBe(false);
 await host.mutation(api.lumaAccounts.disconnect,{id:accountId});
 expect(await t.mutation(internal.lumaData.upsertPage,{id:first!._id,run:first!.run!,guests:[]})).toBe(false);
 await t.run(async c=>{await c.db.patch("lumaConnections",first!._id,{nextPoll:1});});
 await t.mutation(internal.lumaData.poll,{});
 expect((await t.run(c=>c.db.get("lumaConnections",first!._id)))?.nextPoll).toBeUndefined();
});
