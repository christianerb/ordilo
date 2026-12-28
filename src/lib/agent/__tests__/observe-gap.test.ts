import {expect,it,vi} from "vitest";
import {observeTurn} from "../observe-turn";

const create=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/ai/chat-client",()=>({chatClient:()=>({responses:{create}})}));
vi.mock("@/lib/analytics/api-usage",()=>({withUsageScope:(_:unknown,run:()=>unknown)=>run()}));

it.each([
  ["Ari attends North Academy.","Ari",false],
  ["Ari attends North Academy.",null,false],
  ["North Academy.",null,true],
] as const)("checks the model span for %s with subject %s",async(text,subject,valid)=>{
  create.mockResolvedValueOnce({status:"completed",output_text:JSON.stringify({
    kind:"institution_name",subject,institution:"North Academy",
  })});
  const result=await observeTurn("synthetic",{text,members:[{id:"1",name:"Jo"}],revision:"v",now:1,
    gap:{field:"education",revision:"v",memberId:"1",expiresAt:2}});
  if (valid) expect(result?.value).toBe("North Academy");
  else expect(result).toBeNull();
});
