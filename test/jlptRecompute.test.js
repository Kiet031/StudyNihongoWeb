const assert = require('node:assert/strict');
const { test } = require('node:test');
const { plan } = require('../scripts/jlpt/recompute');

function record(extra = {}) {
    return { page: 4, section: 'vocabulary', group: 4, number: 29, prompt: '私のめいはみんな海外に住んでいます。',
        choices: [1, 2, 3, 4].map(id => ({ id, text: `c${id}` })), sourceBox: [258, 1930, 1731, 2080],
        reviewStatus: 'needs_review', reviewFlags: ['check_underline'], ...extra };
}

test('a lost underline is restored from the fresh scan of the same question', () => {
    const fresh = record({ promptUnderlines: [[2, 4]], reviewFlags: [] });
    const { next } = plan(record(), [fresh]);
    assert.deepEqual(next.promptUnderlines, [[2, 4]]);
    assert.deepEqual(next.reviewFlags, []);
});

test('reviewed, edited or reworded questions are left alone', () => {
    const fresh = record({ promptUnderlines: [[2, 4]] });
    assert.equal(plan(record({ reviewStatus: 'reviewed' }), [fresh]).skip, 'reviewed');
    assert.equal(plan(record({ edited: true }), [fresh]).skip, 'edited');
    assert.equal(plan(record({ prompt: '私のめいは海外に住んでいます。' }), [fresh]).skip, 'text_differs');
    assert.equal(plan(record({ page: 5 }), [fresh]).skip, 'unmatched');
});
