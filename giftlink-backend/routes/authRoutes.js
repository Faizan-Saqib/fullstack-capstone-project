const express = require('express');
const router = express.Router();
const bcryptjs = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const connectToDatabase = require('../models/db');
const dotenv = require('dotenv');
const pino = require('pino');

dotenv.config();
const logger = pino();
const JWT_SECRET = process.env.JWT_SECRET || 'jwtsecret';

// Register endpoint
router.post(
    '/register',
    [
        body('email', 'Please enter a valid email').isEmail(),
        body('password', 'Password must be at least 6 characters').isLength({ min: 6 }),
    ],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            logger.error('Validation errors in register:', errors.array());
            return res.status(400).json({ errors: errors.array() });
        }

        try {
            const db = await connectToDatabase();
            const collection = db.collection('users');

            const existingUser = await collection.findOne({ email: req.body.email });
            if (existingUser) {
                logger.error('User already exists');
                return res.status(400).json({ error: 'User already exists' });
            }

            const salt = await bcryptjs.genSalt(10);
            const hash = await bcryptjs.hash(req.body.password, salt);

            const newUser = await collection.insertOne({
                email: req.body.email,
                firstName: req.body.firstName,
                lastName: req.body.lastName,
                password: hash,
                createdAt: new Date(),
            });

            const payload = {
                user: {
                    id: newUser.insertedId,
                },
            };

            const authtoken = jwt.sign(payload, JWT_SECRET);
            logger.info('User registered successfully');
            res.json({ authtoken, email: req.body.email, name: req.body.firstName });
        } catch (e) {
            logger.error(e.message);
            return res.status(500).send('Internal Server Error');
        }
    }
);

// Login endpoint
router.post(
    '/login',
    [
        body('email', 'Please enter a valid email').isEmail(),
        body('password', 'Password cannot be blank').exists(),
    ],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            logger.error('Validation errors in login:', errors.array());
            return res.status(400).json({ errors: errors.array() });
        }

        try {
            const db = await connectToDatabase();
            const collection = db.collection('users');

            const theUser = await collection.findOne({ email: req.body.email });
            if (!theUser) {
                logger.error('User not found');
                return res.status(404).json({ error: 'User not found' });
            }

            const passwordMatch = await bcryptjs.compare(req.body.password, theUser.password);
            if (!passwordMatch) {
                logger.error('Passwords do not match');
                return res.status(400).json({ error: 'Wrong password' });
            }

            const userName = theUser.firstName;
            const userEmail = theUser.email;

            const payload = {
                user: {
                    id: theUser._id,
                },
            };

            const authtoken = jwt.sign(payload, JWT_SECRET);
            logger.info('User logged in successfully');
            res.status(200).json({ authtoken, userName, userEmail });
        } catch (e) {
            logger.error(e.message);
            return res.status(500).send('Internal Server Error');
        }
    }
);

// Update user endpoint
router.put('/update', async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        logger.error('Validation errors in update:', errors.array());
        return res.status(400).json({ errors: errors.array() });
    }

    try {
        const email = req.headers.email;
        if (!email) {
            logger.error('Email not found in the request headers');
            return res.status(400).json({ error: 'Email not found in the request headers' });
        }

        const db = await connectToDatabase();
        const collection = db.collection('users');

        const existingUser = await collection.findOne({ email });
        if (!existingUser) {
            logger.error('User not found');
            return res.status(404).json({ error: 'User not found' });
        }

        existingUser.firstName = req.body.name || existingUser.firstName;
        existingUser.updatedAt = new Date();

        const updatedUser = await collection.findOneAndUpdate(
            { email },
            { $set: existingUser },
            { returnDocument: 'after' }
        );

        const payload = {
            user: {
                id: existingUser._id,
            },
        };

        const authtoken = jwt.sign(payload, JWT_SECRET);
        logger.info('User updated successfully');
        res.json({ authtoken, name: existingUser.firstName });
    } catch (e) {
        logger.error(e.message);
        return res.status(500).send('Internal Server Error');
    }
});

module.exports = router;
