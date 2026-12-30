import {M} from './chars.js';

export const OUT={
 santa:{f:{eye:.9,nw:1.25,age:.7,cheek:.9,brow:.3,smile:.8,tilt:-.4},santa:1,top:0xa3060c,pants:0x9a060b,trim:0xf2efe8,belly:.15,wide:1.12,hem:.76,belt:1,boots:0x0c0a0a,bootH:.42,glove:0x111010,skin:0xd99a7c,hair:0xf0eeea,brow:0xf0eeea,specs:1,chub:.9,redNose:1,eye:0x3f6fa8,leg:1.12,arm:1.1},
 king1:{f:{jaw:.9,cheek:.8,tilt:.9,smile:-.3,brow:.8},top:0xe9e4da,pants:0xe4dfd4,shirt:0x14060a,tmat:M.cloth,hem:.84,skin:0xc08a68,hair:0x15100d,hairS:'slick',shades:1,goatee:1,chain:1,belly:.07,wide:1.1,boots:0x1a0d08,chub:.4},
 king2:{f:{nw:1.3,jaw:1,tilt:.8,smile:-.4,lip:1.2,age:.35},top:0x3c0f52,pants:0x15131a,furcol:0x8a7a68,tmat:M.silk,hem:.66,shirt:0x0b0b0d,skin:0x7a4c34,hair:0x0c0a09,hat:'fedora',hatc:0x2b0b3a,shades:1,chain:1,belly:.05,wide:1.12,tache:1,boots:0x201018},
 king3:{f:{cheek:1.2,tilt:.8,smile:-.2,np:.8,lip:1.3},fem:1,top:0x101014,pants:0x0d0d10,furcol:0xd8d2c8,tmat:M.leather,hem:.62,shirt:0x7a0a14,skin:0xe0b196,hair:0x7c1a12,hairS:'long',shades:1,chain:1,boots:0x0a0a0a},
 king4:{f:{nw:1.3,tilt:.9,eye:.75,age:.8,smile:-.5,brow:1},top:0x0b4d38,pants:0x0b4d38,stripe:0xe8e8e8,tmat:M.silk,hem:.9,skin:0xd7a184,hair:0x8d8478,hairS:'short',goatee:1,chain:1,belly:.2,wide:1.2,chub:1,boots:0xe8e8e8,leg:1.15,stubble:1},
 goon:{f:{jaw:1.2,nw:1.15,tilt:1,eye:.8,smile:-.5,brow:1},top:0x0d0e11,puff:.03,pants:0x15161a,hat:'beanie',hatc:0x0a0a0c,skin:0xb98062,stubble:1,wide:1.1,arm:1.1,boots:0x0a0a0a,glove:0x0c0c0c},
 goon2:{f:{jaw:1.1,nw:1.25,tilt:1,eye:.85,brow:.9},top:0x1b1e26,puff:.028,pants:0x0f1013,hat:'cap',hatc:0x111,mask:0x0b0b0c,skin:0x6d4530,wide:1.14,arm:1.15,boots:0xe0e0e0,glove:0x0c0c0c},
 nice1:{f:{nw:1.2,lip:1.45,cheek:.8,smile:.8,tilt:-.3,eye:1.15},fem:1,top:0x3f7f93,pants:0x37707f,skin:0x8a5a3e,hair:0x120d0a,hairS:'afro',scarf:0xe7e1d2,boots:0xe5e5e5},
 nice2:{f:{np:.8,smile:.7,tilt:-.3,cheek:.5},fem:1,top:0xb5563c,pants:0x26314a,skin:0xe6b89c,hair:0x5a3218,hairS:'long',scarf:0xefe6d0,hem:.8,boots:0x4a2c1a},
 nice3:{f:{jaw:.8,np:1.15,smile:.6,tilt:-.2,brow:.9},top:0x20364f,pants:0x1c1e24,stripe:0xd8d24a,skin:0xcf9a78,hair:0x3a2415,hairS:'short',tache:1,boots:0x111111,wide:1.08},
 nice4:{f:{age:.95,np:1.15,nl:.6,eye:.85,smile:.7,tilt:-.5,cheek:.8},top:0x5d6b3a,pants:0x4a3c2e,skin:0xdba98a,hair:0xb8b2a8,hairS:'short',specs:1,tache:1,belly:.1,wide:1.04,scarf:0x7a1f1f,boots:0x3a2416},
 nice5:{f:{nw:1.25,lip:1.3,jaw:.8,smile:.8,tilt:-.2},top:0xe8e6e0,pants:0x222428,skin:0x5e3a27,hair:0x0d0a08,hat:'beanie',hatc:0xa82a22,pom:1,boots:0x3a2416,puff:.02,stubble:1},
 nice6:{f:{age:.85,eye:.95,smile:.8,tilt:-.5,nl:.4},fem:1,top:0x6f2f55,pants:0x2a2a33,skin:0xd9a883,hair:0xc9c4bb,hairS:'long',specs:1,hem:.72,belly:.05,boots:0x33201a},
 p1:{f:{jaw:.8,smile:.3},top:0x23364d,puff:.028,pants:0x1d222b,skin:0xd5a07f,hat:'beanie',hatc:0x7d2323,pom:1,boots:0x2a1c14,glove:0x222222},
 p2:{f:{np:.85,cheek:.9,lip:1.1},fem:1,top:0xc9b48f,hem:.62,pants:0x17181d,skin:0xe2b49a,hair:0x2b1810,hairS:'long',scarf:0x8c2630,boots:0x1b1210,glove:0x3a1d18},
 p3:{f:{jaw:1,np:1.1,age:.3,brow:.7},top:0x2c2d31,hem:.6,pants:0x1a1b20,shirt:0xdedede,tie:0x6d1520,skin:0xc99271,hair:0x1c130d,hairS:'short',boots:0x0e0b0a,glove:0x101010},
 p4:{f:{nw:1.15,lip:1.4,smile:.5},fem:1,top:0xa83a56,puff:.026,pants:0x2b3a55,skin:0x7b4c35,hat:'beanie',hatc:0xe5e0d6,pom:1,boots:0x5b3a22,glove:0xe5e0d6},
 p5:{f:{nw:1.25,lip:1.25,age:.3,jaw:.7},top:0x6a5130,hem:.86,pants:0x2f3644,skin:0x6a422d,hair:0x0e0b09,hairS:'short',goatee:1,scarf:0x36506a,boots:0x3c2414},
 p6:{f:{jaw:.9,nl:.5,age:.25,brow:.6},top:0x3f5c3a,puff:.03,pants:0x3a3128,skin:0xe0ad90,hat:'cap',hatc:0x1f2d46,stubble:1,hair:0x6b4526,boots:0x23180f,glove:0x1b1b1b}
};
