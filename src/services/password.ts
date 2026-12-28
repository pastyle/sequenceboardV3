const toHex = (bytes: Uint8Array): string => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

const derive = async (password: string, salt: string): Promise<string> => {
    // Browsers only offer crypto.subtle on https and localhost
    if (!globalThis.crypto?.subtle) throw new Error('Private rooms need https or localhost');
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 200_000 }, key, 256
    );
    return toHex(new Uint8Array(bits));
};

export const hashPassword = async (password: string) => {
    const passwordSalt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    return { passwordSalt, passwordHash: await derive(password, passwordSalt) };
};

interface StoredPassword {
    password?: string;
    passwordSalt?: string;
    passwordHash?: string;
}

export const checkPassword = async (attempt: string | undefined, stored: StoredPassword): Promise<boolean> => {
    if (!attempt) return false;
    if (stored.passwordHash && stored.passwordSalt) {
        return (await derive(attempt, stored.passwordSalt)) === stored.passwordHash;
    }
    return attempt === stored.password; // Room created before passwords were hashed
};
