// The ground a control sits on. Dark hero grounds (the hero panel over photo, grain, or solid, and the
// landing closing calls to action) set 'hero', so a primary button there stays visible (see button.tsx).
import * as React from 'react';

export type Ground = 'page' | 'hero';

export const GroundContext = React.createContext<Ground>('page');
