import type { AuthSession } from "../types";
const SESSION_KEY="testauto_session", CONTEXT_KEY="testauto_context";
interface ProjectContext { projectId?:number; environmentId?:number; hostFilters?:string[] }
const hasChromeStorage=()=>typeof chrome!=="undefined"&&Boolean(chrome.storage?.local);
async function getValue<T>(key:string):Promise<T|null>{if(hasChromeStorage()){const result=await chrome.storage.local.get(key);return result[key] as T??null}const raw=localStorage.getItem(key);return raw?JSON.parse(raw) as T:null}
async function setValue<T>(key:string,value:T|null){if(hasChromeStorage()){if(value===null)await chrome.storage.local.remove(key);else await chrome.storage.local.set({[key]:value});return}if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify(value))}
export const sessionStorage={get:()=>getValue<AuthSession>(SESSION_KEY),set:(session:AuthSession|null)=>setValue(SESSION_KEY,session)};
export const contextStorage={get:()=>getValue<ProjectContext>(CONTEXT_KEY),set:(context:ProjectContext)=>setValue(CONTEXT_KEY,context)};
