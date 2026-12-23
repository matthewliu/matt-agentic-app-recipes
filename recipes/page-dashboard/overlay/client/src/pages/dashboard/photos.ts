// Demo photo for the dashboard's "This quarter" band. The active theme supplies it (theme.photos.band): the theme
// recipe ships the file and its credit in client/assets/themes/<id>/. With no theme photo, the band shows the kit's
// drawn picture.
import type { ImageSourcePropType } from 'react-native';

import { theme as activeTheme, type Theme, type ThemePhotos } from '@/components/ui/theme';

/** true: show the theme's demo photo. false: show the drawn picture, which needs no photo file. */
export const USE_PHOTOS = true;

type Picture = { photo: ImageSourcePropType | null; label: string };

/** The picture for a theme photo slot: the photo and the name with what it shows, or no photo and the plain name. */
export function themePicture(slot: keyof ThemePhotos, name: string, theme: Theme = activeTheme, usePhotos = USE_PHOTOS): Picture {
  const photo = usePhotos ? theme.photos?.[slot] : undefined;
  return photo ? { photo: photo.source, label: `${name}: ${photo.alt}` } : { photo: null, label: name };
}
