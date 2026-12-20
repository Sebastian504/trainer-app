import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseWorkout } from '../src/workout';

/** The JSON examples in the coach skill and the format documentation must be valid workouts. */
const examples = (file: string) =>
  [...readFileSync(file, 'utf8').matchAll(/```json\n([\s\S]*?)```/g)]
    .map((m) => m[1]!)
    .filter((t) => /"segments"/.test(t) && /"name"/.test(t) && !/"format"/.test(t));

describe('documentation examples', () => {
  for (const file of ['skills/trainer-coach-folder/SKILL.md', 'docs/workout-format.md']) {
    it(`${file} examples are valid workouts`, () => {
      const list = examples(file);
      expect(list.length).toBeGreaterThan(0);
      for (const text of list) {
        const r = parseWorkout(text);
        expect(r.ok, r.ok ? '' : r.error).toBe(true);
      }
    });
  }

  it('the skill describes the new fields and no longer the three CP files', () => {
    const skill = readFileSync('skills/trainer-coach-folder/SKILL.md', 'utf8');
    for (const word of ['category', 'note', 'ramp', 'cpEffort', 'source', 'scale', 'gradient']) {
      expect(skill).toContain(`\`${word}\``);
    }
    expect(skill).not.toContain('Critical power test 1 (3 min)');
    expect(skill).toContain('CP + W′ ÷ t');
  });
});
