export function unique<T>(list: readonly T[]): T[] {
    return Array.from(new Set(list));
}
