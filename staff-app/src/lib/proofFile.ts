export async function retainProofFile(uri:string):Promise<string>{
 if(!uri.startsWith('blob:'))return uri;
 const blob=await(await fetch(uri)).blob();
 return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('Photo could not be saved on this browser'));reader.readAsDataURL(blob);});
}
export async function readProofFile(uri:string){const response=await fetch(uri);if(!response.ok)throw new Error('Saved photo is unavailable');return new Uint8Array(await response.arrayBuffer());}
export async function removeProofFile(_uri:string){}
