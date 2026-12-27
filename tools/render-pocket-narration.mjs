// Authoring-only local CPU backend for Kyutai Pocket TTS. No model download or
// remote inference from this function. Exact released stock embeddings only.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';

export const POCKET_PINS = Object.freeze({
  'pocket-tts-3.3.0-x86_64-unknown-linux-gnu/pocket-tts': '3bb8962b52b04be0144fba2ac01f4a9f2b390337649d7b2460b722f1830f4c51',
  'official-config.yaml': 'dd92bc4b65b4721dc4f25b9d7664500cc90f7130526c4f0bdb832f686c54b3be',
  'model.safetensors': '4c56cbd171c63e8a26ea61f5d48b8a0cd8f3c51f4652c0ab9a19bfcced8c931d',
  'tokenizer.json': 'f498428e1eafee50492f7be13dc9bfafcfc12e508cd0eb1b01c92ecd5d8c6687',
  'alba.safetensors': '5850f417028fb2bf6de31e5e395e56ee7a21ac0e52ef31aebd4a6a2847d72e9c',
  'jane.safetensors': 'f802b7b0ce91578dc5448e1cdf4827695e64a34cc6b2f95989dc335082522887',
});
const BINARY = 'pocket-tts-3.3.0-x86_64-unknown-linux-gnu/pocket-tts';

export async function renderPocketNarration({assets, voice, paragraphs, workDir, output}) {
  if (!['alba','jane'].includes(voice) || !Array.isArray(paragraphs) || !paragraphs.length ||
      !paragraphs.every(text => typeof text === 'string' && text.trim())) throw Error('Invalid approved Pocket TTS input');
  const root = resolve(assets);
  const required = [BINARY, 'official-config.yaml', 'model.safetensors', 'tokenizer.json', voice + '.safetensors'];
  for (const file of required) {
    if (createHash('sha256').update(await readFile(join(root,file))).digest('hex') !== POCKET_PINS[file])
      throw Error('Wrong or corrupted pinned Pocket TTS asset: ' + file);
  }
  const binary=join(root,BINARY);
  if (execFileSync(binary,['--version'],{encoding:'utf8'}).trim() !== 'pocket-tts 3.3.0') throw Error('Wrong Pocket TTS runtime');
  // Configure the publicly released no-cloning checkpoint explicitly. All
  // paths are local; no protected checkpoints, auth, raw reference audio or
  // fallback implementation are used.
  const original=await readFile(join(root,'official-config.yaml'),'utf8');
  const quoted=file=>JSON.stringify(join(root,file));
  const config=original
    .replace(/^weights_path:.*$/m,'weights_path: '+quoted('model.safetensors'))
    .replace(/^weights_path_without_voice_cloning:.*$/m,'weights_path_without_voice_cloning: '+quoted('model.safetensors'))
    .replace(/^([ \t]*)tokenizer_path:.*$/m,'$1tokenizer_path: '+quoted('tokenizer.json'));
  if (/hf:\/\/|https?:\/\//.test(config.replace(/^#.*$/gm,''))) throw Error('Nonlocal configuration refused');
  const configPath=join(workDir,'local-config.yaml'), wav=join(workDir,'narration.wav');
  await writeFile(configPath,config);
  // Pocket TTS handles long text by its official 50-token chunker. The whole
  // normalized title and body are supplied, including heading/paragraph breaks.
  const script=paragraphs.join('\n\n');
  execFileSync(binary,['generate','--config',configPath,'--voice',join(root,voice+'.safetensors'),
    '--text',script,'--device','cpu','--temperature','0.3','--sampler-decode-steps','1','--max-tokens','50','--output-path',wav],
    {stdio:'inherit', env:{...process.env, RAYON_NUM_THREADS:'2', OMP_NUM_THREADS:'2', HF_HUB_OFFLINE:'1'}});
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',wav,
    '-af','loudnorm=I=-18:TP=-1.5:LRA=7','-ar','24000','-ac','1','-c:a','libmp3lame','-b:a','48k',output],{stdio:'inherit'});
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-i',output,'-f','null','-'],{stdio:'inherit'});
}
