import {Directory,File,Paths} from 'expo-file-system';
import * as Crypto from 'expo-crypto';
export async function retainProofFile(uri:string){const folder=new Directory(Paths.document,'pending-collection-proofs');if(uri.startsWith(folder.uri+'/'))return uri;folder.create({idempotent:true,intermediates:true});const target=new File(folder,Crypto.randomUUID()+'.jpg');await new File(uri).copy(target);return target.uri;}
export async function readProofFile(uri:string){return new File(uri).bytes();}
export async function removeProofFile(uri:string){const root=new Directory(Paths.document,'pending-collection-proofs').uri;if(uri.startsWith(root+'/')){const file=new File(uri);if(file.exists)await file.delete();}}
