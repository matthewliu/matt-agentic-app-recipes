// Extra sections at the end of the home page. The app owns this file. Another recipe or the app adds a section
// here, for example a "Your orders" card. The page renders each one in order, after its own sections.
import type * as React from 'react';

export type HomeSection = {
  /** A stable key, unique in this list. */
  id: string;
  /** The section's content. It brings its own heading. */
  Component: React.ComponentType;
};

export const EXTRA_SECTIONS: HomeSection[] = [];
