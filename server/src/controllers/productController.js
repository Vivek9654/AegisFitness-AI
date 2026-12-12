import { getProduct, listProducts } from '../services/productCatalogService.js';

export async function getProducts(request, response) { response.json({ data: await listProducts(request.validated.query) }); }
export async function getProductDetails(request, response) { response.json({ data: await getProduct(request.validated.params.productKey) }); }
