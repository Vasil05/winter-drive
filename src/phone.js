// Чи це телефон або планшет: головний вказівник — палець. Усе полегшене для них стоїть за цією умовою, тож на комп'ютері шейдери й картинка лишаються ті самі.
export const PHONE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
// Де на заході дерева кидають тінь: коло (x, z, радіус), зсунуте до сонця, бо звідти тінь довга. 0 — ніч. Пише sunset.js, читають world.js і trees.js
export const CAST = { value: new Float32Array([0, 0, 0]) };
export const dusky = (code) => (PHONE ? '' : code); // шматок шейдера для заходу сонця: на телефоні заходу немає, тож немає і його коду
