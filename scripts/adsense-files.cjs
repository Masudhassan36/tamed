/* eslint-disable @typescript-eslint/no-require-imports -- Static export helper. */
const fs=require('node:fs'),path=require('node:path');
module.exports=function writeAdSenseFiles(directory,settings){
 const value=settings.publisherId;
 if(value!==''&&!/^(?:ca-)?pub-\d{16}$/.test(value))throw new Error('AdSense publisherId must be empty or the real pub-/ca-pub- ID with 16 digits.');
 const client=value?(value.startsWith('ca-')?value:'ca-'+value):null;
 for(const [name,slot] of Object.entries(settings.slots))if(slot!==''&&!/^\d{6,20}$/.test(slot))throw new Error('Invalid AdSense ad-unit ID for '+name);
 if(settings.enabled&&(!client||!settings.siteApproved||!settings.consentConfigured))throw new Error('AdSense activation needs the publisher ID, approved site and configured consent messages.');
 if(client){fs.writeFileSync(path.join(directory,'ads.txt'),'google.com, '+client.slice(3)+', DIRECT, f08c47fec0942fa0\n');}
 return client;
};
