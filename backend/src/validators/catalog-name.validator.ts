import { z } from 'zod';
import { normalizeCatalogName } from '../utils/catalog-name';

export const catalogNameSchema = z.string().overwrite(normalizeCatalogName).min(1).max(255);
