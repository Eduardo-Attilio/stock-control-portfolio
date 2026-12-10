import { limitValidation } from '../middlewares/validation-budget.middleware';
import { Router } from "express";
import * as categoryController from '../controllers/category.controller';

const router = Router();

// POST /api/categories - Create a new category
router.post('/', categoryController.createCategory);
router.post('/validate', limitValidation, categoryController.validateCategoryCreation);

// GET /api/categories - List all categories (with includeProductCount flag)
router.get('/', categoryController.listCategories);

// GET /api/categories/:id - Get category by id
router.get('/:id', categoryController.getCategory);

// PUT /api/categories/:id - Update category by id
router.put('/:id', categoryController.updateCategory);

// DELETE /api/categories/:id - Delete category by id
router.delete('/:id', categoryController.deleteCategory);

router.post('/:id/reactivate', categoryController.reactivateCategory);
router.delete('/:id/permanent', categoryController.purgeCategory);

export default router;
