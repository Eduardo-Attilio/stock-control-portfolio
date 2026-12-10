import { limitValidation } from '../middlewares/validation-budget.middleware';
import { Router } from "express";
import * as productController from '../controllers/product.controller';

const router = Router();

// POST /api/products - Create a new product
router.post('/', productController.createProduct);
router.post('/validate', limitValidation, productController.validateProductCreation);

// GET /api/products - List products (pagination & name search)
router.get('/', productController.listProducts);

// GET /api/products/:id - Get product by id
router.get('/category-options', productController.listCategoryOptions);
router.get('/name-options', productController.listProductNameOptions);
router.get('/:id', productController.getProduct);

// PUT /api/products/:id - Update product by id
router.put('/:id', productController.updateProduct);

// DELETE /api/products/:id - Delete product by id
router.delete('/:id', productController.deleteProduct);

router.post('/:id/reactivate', productController.reactivateProduct);
router.delete('/:id/permanent', productController.purgeProduct);

export default router;
