// Run with node --test tools/test-dive-song.mjs. No browser or sound device needed.
import assert from 'node:assert/strict';
import test from 'node:test';
import { composeDive, renderSong } from '../ocean-refined/dive-song.js';

const empty = { time: 310, seen: {}, sites: {} };
const record = {
  ...empty, sites: { projects: { t: 111 } },
  seen: { orca: { t: 42 }, 'manta-ray': { t: 109 }, clownfish: { t: 127 } },
  keepsakes: [{ t: 108, name: 'Gold compass' }]
};
const sites = { projects: { name: 'The Wreck' } };
const depthAt = t => 40 * Math.sin(Math.PI * t / empty.time);
const song = composeDive(record, depthAt, sites);

test('the melody follows the dive, preserving event time and grouped discoveries', () => {
  assert.equal(song.length, 32);
  assert.ok(song[15].pitch < song[0].pitch);
  assert.equal(song.at(-1).pitch, song[0].pitch);
  assert.equal(song[4].time, 42);
  assert.equal(song[4].marks[0].name, 'Orca');
  assert.equal(song[11].time, 108);
  assert.deepEqual(song[11].marks.map(m => m.name), ['Gold compass', 'The Wreck', 'Reef manta ray']);
  assert.notEqual(song[4].marks[0].kind, song[13].marks[0].kind);
  assert.ok(song.every(note => note.depth === depthAt(note.time)));
});

test('a short, empty dive and a long, busy one have the same bounded score', () => {
  const plain = composeDive({ ...empty, time: 4 }, () => 0, sites);
  const long = composeDive({ ...empty, time: 7200, seen: { orca: { t: 7200 } } }, () => 40, sites);
  assert.equal(long.length, plain.length);
  assert.equal(long.at(-1).marks[0].name, 'Orca');
  assert.equal(plain.flatMap(n => n.marks).length, 0);
});

test('the saved WAV is a deterministic, audible 16-second song with chimes and a clean ending', () => {
  const wav = renderSong(song), header = Buffer.from(wav);
  assert.equal(header.toString('ascii', 0, 4), 'RIFF');
  assert.equal(header.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(header.toString('ascii', 36, 40), 'data');
  assert.equal(header.readUInt32LE(40), wav.byteLength - 44);
  assert.equal(header.readUInt32LE(28) * 16, wav.byteLength - 44);
  const samples = new Int16Array(wav, 44);
  assert.equal(samples[0], 0);
  assert.equal(samples.at(-1), 0);
  assert.ok(samples.some(value => Math.abs(value) > 1000));
  assert.ok(samples.every((value, i) => !i || Math.abs(value - samples[i - 1]) < 20000));
  assert.ok(header.equals(Buffer.from(renderSong(song))));
  assert.ok(!header.equals(Buffer.from(renderSong(song.map(note => ({ ...note, marks: [] }))))));
});
