import fs from 'node:fs';
import path from 'node:path';
const root=process.cwd();
const canonical=path.join(root,'src/app/(app)/(tabs)/communities.tsx');
if(!fs.existsSync(canonical))throw new Error('Copy the phase source into your project before running this command.');
const old=path.join(root,'src/app/(app)/communities/index.tsx');
if(fs.existsSync(old)){
 const backup=path.join(root,'upgrade-backups/phase31-2-3/communities-index.tsx.txt');
 fs.mkdirSync(path.dirname(backup),{recursive:true});
 fs.copyFileSync(old,backup,fs.constants.COPYFILE_EXCL);
 fs.unlinkSync(old);
 console.log('Obsolete Communities index backed up under upgrade-backups/phase31-2-3 and removed. Exclude upgrade-backups from commits.');
}else console.log('No obsolete Communities route found.');
