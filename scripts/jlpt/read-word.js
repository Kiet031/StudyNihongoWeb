const WordExtractor = require('word-extractor');

new WordExtractor().extract(process.argv[2]).then(document => {
    process.stdout.write(document.getBody());
}).catch(() => {
    process.exitCode = 1;
});
