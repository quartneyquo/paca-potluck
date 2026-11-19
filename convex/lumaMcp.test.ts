/// <reference types="vite/client" />
import {beforeEach,afterEach,expect,it,vi} from "vitest";
import {convexTest} from "convex-test";
import limiter from "@convex-dev/rate-limiter/test";
import schema from "./schema";
import {api,internal} from "./_generated/api";
import {seal} from "./lumaSecrets";
const tools=vi.hoisted(()=>({call:vi.fn(),connect:vi.fn(),close:vi.fn()}));
vi.mock("@modelcontextprotocol/sdk/client/index.js",()=>({Client:class {connect=tools.connect;close=tools.close;callTool=tools.call;}}));
const modules=import.meta.glob("./**/*.ts");
beforeEach(()=>{vi.stubEnv("CONVEX_SITE_URL","https://test.convex.site");vi.stubEnv("LUMA_ENCRYPTION_KEY","a".repeat(64));vi.clearAllMocks();});
afterEach(()=>{vi.unstubAllEnvs();});
const event={view:"manage",access:"manage",id:"evt-test",name:"Potluck",url:"https://luma.com/potluck",start_at:"2026-12-12T23:00:00Z",hosts:[{name:"Host"}]};
async function fixture(){
 const t=convexTest(schema,modules);limiter.register(t);const user=await t.run(c=>c.db.insert("users",{name:"Host"}));const host=t.withIdentity({subject:user,issuer:"https://test.convex.site"});
 const accountId=await t.mutation(internal.lumaOAuthData.store,{owner:user,encryptedKey:await seal("oauth-test",user),expiresAt:Date.now()+3600000,fingerprint:"mcp"});
 tools.call.mockImplementation(async({name,arguments:a})=>({structuredContent:name==="lookup_entity"?{entity:{type:"event",event:{id:event.id}}}:name==="get_event"?event:name==="list_calendars"?{entries:[{id:"cal-test",name:"My calendar",private:"not sent"}]}:name==="list_calendar_events"?{entries:[{platform:"luma",access:"manage",id:event.id,name:event.name,url:event.url,start_at:event.start_at},{platform:"luma",access:"view",id:"evt-notmine",name:"Not mine"}],has_more:false}:name==="list_guests"?{entries:[{id:a.cursor?"gst-2":"gst-1",user_name:"Guest",user_email:a.cursor?"two@example.com":"one@example.com",approval_status:"approved",event_tickets:[{}],phone_number:"not stored"}],has_more:!a.cursor,...(!a.cursor?{next_cursor:"page-2"}:{})}:null}));
 return {t,host,accountId,user};
}
it("lists only managed events, previews imports, and blocks another host",async()=>{
 const {t,host,accountId}=await fixture();
 expect(await host.action(api.lumaOAuth.calendars,{accountId})).toEqual([{id:"cal-test",name:"My calendar"}]);
 const events=await host.action(api.lumaOAuth.events,{accountId,calendarId:"cal-test"});expect(events.entries).toHaveLength(1);
 expect((await host.action(api.luma.preview,{accountId,link:event.url})).title).toBe("Potluck");
 const stranger=await t.run(c=>c.db.insert("users",{}));await expect(t.withIdentity({subject:stranger,issuer:"https://test.convex.site"}).action(api.lumaOAuth.calendars,{accountId})).rejects.toThrow(/unavailable/);
 expect(tools.close).toHaveBeenCalledTimes(3);
});
it("paginates real MCP guest shapes, hashes emails and rejects repeated cursors",async()=>{
 const {t,host,accountId}=await fixture();
 await host.mutation(internal.lumaData.connect,{accountId,slug:"f".repeat(32),details:{lumaId:event.id,luma:event.url,title:event.name,when:"2026-12-12T15:00",address:"",description:"",linkedCover:"",plus:false,hostName:"Host"}});
 const id=await t.run(async c=>{const row=(await c.db.query("lumaConnections").first())!;await c.db.patch("lumaConnections",row._id,{run:"run-test"});return row._id;});
 const first=await t.action(internal.lumaOAuth.readPage,{id,run:"run-test"});expect(first?.next).toBe("page-2");expect(JSON.stringify(first)).not.toContain("one@example.com");expect(JSON.stringify(first)).not.toContain("phone_number");
 const last=await t.action(internal.lumaOAuth.readPage,{id,run:"run-test",cursor:"page-2"});expect(last?.next).toBeNull();expect(last?.details).toBeUndefined();
 tools.call.mockResolvedValue({structuredContent:{entries:[],has_more:true,next_cursor:"page-2"}});
 await expect(t.action(internal.lumaOAuth.readPage,{id,run:"run-test",cursor:"page-2"})).rejects.toThrow(/pagination/);
});
