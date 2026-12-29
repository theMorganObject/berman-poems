export interface Category {
  /** Stable lowercase identifier, e.g. "family" or "natural-world". */
  slug: string;
  name: string;
  description?: string;
}

export interface ThematicCategory extends Category {
  id: string;
  parentId: string | null;
  sortOrder: number;
  status: 'active' | 'draft' | 'archived';
  coverImage?: string;
  hideWhenEmpty?: boolean;
  createdAt?: string;
  updatedAt?: string;
}
