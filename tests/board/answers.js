// The integration's answers, recorded from the real one (tests/core/recorded.test.js holds them to it), for a test of how an
// answer is shown: fake.answers = { 'functions_board/version_plan': () => answer('version_plan', { values: ['…'] }) }.
const kept = require('./answers.json');
const answer = (type, over) => Object.assign(JSON.parse(JSON.stringify(kept[type])), over || {});
module.exports = { answer };
