import express, { Router } from 'express';
import authController from './controllers/authController.js';
import tdeeController from './controllers/tdeeController.js';
import profileController from './controllers/profileController.js';
import { authMiddleware } from './middlewares/authMiddleware.js';
import testController from './controllers/testController.js';


const routes = Router();


routes.use("/", testController)

routes.use('/auth', authController)

routes.use('/test-tdee', tdeeController)

routes.use('/profile', authMiddleware, profileController)



export default routes