import { createContext } from 'react';

// Pengendali gulir halaman milik aplikasi ({ stop, start }), mis. Lenis pada aplikasi pelanggan. Dialog menghentikannya
// selama terbuka. Null berarti gulir bawaan browser, yang cukup dikunci lewat CSS.
export const PageScrollContext = createContext(null);
