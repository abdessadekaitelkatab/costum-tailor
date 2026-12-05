import { Platform } from 'react-native';
export const C = { ink: '#111111', ivory: '#F5F2EC', paper: '#FBFAF7', gold: '#B69A70', goldDark: '#8C7350', stone: '#8A857D', line: '#E3DED4', danger: '#9B2C2C', ok: '#3F6B4E', white: '#FFFFFF' };
export const serif = Platform.select({ ios: 'Bodoni 72', android: 'serif', default: 'Georgia' });
