// What a visitor does on an island, for the scripts beside this one: stand somewhere, choose a menu row, press the one
// action on offer. Things are looked up in the page, so a rebuilt island needs no new numbers here.
import assert from 'node:assert/strict';

export function islandHands(page,{touch,step}){
  const state=()=>page.evaluate(()=>window.oceanShore.state);
  const things=()=>page.evaluate(()=>window.oceanShore.things);
  const press=selector=>touch?page.tap(selector):page.click(selector);
  // A few metres from a thing, looking at it. `from` is the side, in radians round it.
  async function near(thing,away,from=3.2){
    await page.evaluate(([p,d,k])=>{
      const x=p.x+d*Math.sin(k),z=p.z+d*Math.cos(k);
      window.oceanShore.place(x,z,Math.atan2(p.x-x,p.z-z),-.12);
    },[thing,away,from]);
    await step(.4);
  }
  return {
    state,things,press,near,
    jetty:async()=>{const {boat}=await things();await page.evaluate(b=>window.oceanShore.place(b.x-6.4,b.z+.35,1.4,-.1),boat);await step(.4);},
    lagoon:async()=>{await page.evaluate(()=>window.oceanShore.place(-60,12,2.6,-.05));await step(.4);},
    async row(name){
      await press('#shore-more');
      const row=page.locator('#shore-menu [data-row]',{hasText:name});
      await (touch?row.tap():row.click());await step(.3);
    },
    // Press the action, once it is the one expected.
    async act(expected){
      assert.equal((await state()).offer,expected);
      if(touch)await page.tap('#shore-act');else await page.keyboard.press('f');
      await step(.4);
    }
  };
}
