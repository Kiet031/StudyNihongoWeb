const sharp = require('sharp');

const maximumBytes = 3 * 1024 * 1024;
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex');
const formatSignatures = {
    png: (input) => input.subarray(0, 8).equals(pngSignature),
    jpeg: (input) => input[0] === 0xff && input[1] === 0xd8 && input[2] === 0xff,
    webp: (input) => input.toString('ascii', 0, 4) === 'RIFF' && input.toString('ascii', 8, 12) === 'WEBP'
};

async function encodeAvatar(dataUrl) {
    const match = typeof dataUrl === 'string' && /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
    if (!match || match[2].length > maximumBytes * 4 / 3) return null;

    try {
        const input = Buffer.from(match[2], 'base64');
        if (input.toString('base64') !== match[2] || !formatSignatures[match[1]](input)) return null;
        const image = sharp(input, { limitInputPixels: 16_000_000, failOn: 'warning' });
        const { format } = await image.metadata();
        if (format !== match[1]) return null;
        return await image.rotate().resize(512, 512, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 85 }).toBuffer();
    } catch {
        return null;
    }
}

module.exports = { encodeAvatar };
