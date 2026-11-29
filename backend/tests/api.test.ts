import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.STORAGE_PROVIDER = 'local';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/warrantywise_test';
process.env.JWT_SECRET = 'test_jwt_secret_for_vitest';

import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/clients';

const app = createApp();

let userAToken = '';
let userBToken = '';
let productId = '';
let repairId = '';
let documentId = '';

beforeAll(async () => {
  await connectDatabase('mongodb://127.0.0.1:27017/warrantywise_test');
  await mongoose.connection.db?.dropDatabase();
});

afterAll(async () => {
  await mongoose.connection.db?.dropDatabase();
  await disconnectDatabase();
});

describe('WarrantyWise REST API Integration', () => {
  it('registers, logs in, fetches profile, and manages password reset', async () => {
    const regA = await request(app).post('/api/auth/register').send({
      name: 'Alice Tester',
      email: 'alice@example.com',
      password: 'Password123!',
    });
    expect(regA.status).toBe(201);
    expect(regA.body.data.token).toBeTruthy();
    userAToken = regA.body.data.token;

    const regB = await request(app).post('/api/auth/register').send({
      name: 'Bob Intruder',
      email: 'bob@example.com',
      password: 'Password123!',
    });
    expect(regB.status).toBe(201);
    userBToken = regB.body.data.token;

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${userAToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('alice@example.com');

    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'alice@example.com' });
    expect(forgotRes.status).toBe(200);
    const devCode = forgotRes.body.data.devResetCode;
    expect(devCode).toHaveLength(6);

    const resetRes = await request(app).post('/api/auth/reset-password').send({
      email: 'alice@example.com',
      code: devCode,
      newPassword: 'NewPassword456!',
    });
    expect(resetRes.status).toBe(200);

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'NewPassword456!',
    });
    expect(loginRes.status).toBe(200);
    userAToken = loginRes.body.data.token;
  });

  it('uploads document, creates product, enforces ownership, and checks dashboard', async () => {
    const uploadRes = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userAToken}`)
      .field('title', 'MacBook Purchase Invoice')
      .field('type', 'Purchase Invoice')
      .attach('file', Buffer.from('%PDF-1.4 fake invoice pdf content'), {
        filename: 'invoice.pdf',
        contentType: 'application/pdf',
      });
    expect(uploadRes.status).toBe(201);
    documentId = uploadRes.body.data._id;

    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        productName: 'MacBook Air M3',
        brand: 'Apple',
        modelNumber: 'A3113',
        serialNumber: 'SN99887766',
        category: 'Laptops & Computers',
        purchaseDate: '2026-06-01',
        purchasePrice: 1299,
        sellerName: 'Apple Store',
        warrantyDurationMonths: 24,
        invoiceDocumentId: documentId,
      });
    expect(prodRes.status).toBe(201);
    productId = prodRes.body.data.id;
    expect(prodRes.body.data.claimReadiness.score).toBe(100);

    // Ownership isolation check: Bob cannot view or delete Alice's product or document
    const bobGetProd = await request(app)
      .get(`/api/products/${productId}`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(bobGetProd.status).toBe(404);

    const bobGetDoc = await request(app)
      .get(`/api/documents/${documentId}/download`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(bobGetDoc.status).toBe(404);

    // Alice can download her document
    const aliceDownload = await request(app)
      .get(`/api/documents/${documentId}/download`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(aliceDownload.status).toBe(200);

    // Add repair record
    const repairRes = await request(app)
      .post('/api/repairs')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        productId,
        repairDate: '2026-08-15',
        problemDescription: 'Keyboard key sticking',
        repairCenter: 'Apple Genius Bar',
        repairCost: 0,
        repairStatus: 'Completed',
      });
    expect(repairRes.status).toBe(201);
    repairId = repairRes.body.data._id;

    const repairsList = await request(app)
      .get(`/api/repairs/${productId}`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(repairsList.status).toBe(200);
    expect(repairsList.body.data).toHaveLength(1);

    const statsRes = await request(app)
      .get('/api/dashboard/stats')
      .set('Authorization', `Bearer ${userAToken}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.stats.totalProducts).toBe(1);
    expect(statsRes.body.data.stats.activeWarranties).toBe(1);
    expect(statsRes.body.data.recentlyRepairedProducts).toHaveLength(1);

    // Update & Delete repair
    const updateRepair = await request(app)
      .put(`/api/repairs/${repairId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ repairStatus: 'Completed', additionalNotes: 'Replaced keycap under warranty' });
    expect(updateRepair.status).toBe(200);

    const delProduct = await request(app)
      .delete(`/api/products/${productId}`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(delProduct.status).toBe(200);
  });

  it('enforces upload magic-bytes, bad date 400s, duplicate protection, token revocation, and reset lockout', async () => {
    // 1. Spoofed file upload rejected cleanly with 400
    const badUpload = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userAToken}`)
      .field('title', 'Fake Image')
      .field('type', 'Other')
      .attach('file', Buffer.from('not-a-real-jpeg-executable'), {
        filename: 'fake.jpg',
        contentType: 'image/jpeg',
      });
    expect(badUpload.status).toBe(400);

    // 2. Malformed date returns 400 INVALID_DATE instead of 500
    const badDateRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        productName: 'Test Camera',
        brand: 'Sony',
        purchaseDate: 'not-a-date',
        warrantyDurationMonths: 12,
      });
    expect(badDateRes.status).toBe(400);

    // 3. Duplicate product serial detection (409) & allowDuplicate bypass
    const firstProd = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        productName: 'Alpha A7',
        brand: 'Sony',
        serialNumber: 'DUP-SN-001',
        purchaseDate: '2026-02-01',
        purchasePrice: 1800,
        warrantyDurationMonths: 12,
      });
    expect(firstProd.status).toBe(201);

    const dupProd = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        productName: 'Alpha A7',
        brand: 'Sony',
        serialNumber: 'dup-sn-001',
        purchaseDate: '2026-02-01',
        warrantyDurationMonths: 12,
      });
    expect(dupProd.status).toBe(409);

    const allowedDup = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        productName: 'Alpha A7 Backup',
        brand: 'Sony',
        serialNumber: 'DUP-SN-001',
        purchaseDate: '2026-02-01',
        warrantyDurationMonths: 12,
        allowDuplicate: true,
      });
    expect(allowedDup.status).toBe(201);

    // 4. Dashboard totalRepairs counts > 5 repairs accurately and computes expenses
    const createdPid = firstProd.body.data.id;
    for (let i = 0; i < 6; i += 1) {
      const rep = await request(app)
        .post('/api/repairs')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          productId: createdPid,
          repairDate: '2026-05-10',
          problemDescription: `Sensor cleaning ${i + 1}`,
          repairCenter: 'Sony Pro Care',
          repairCost: 25,
          repairStatus: 'Completed',
        });
      expect(rep.status).toBe(201);
    }
    const dashRes = await request(app)
      .get('/api/dashboard/stats')
      .set('Authorization', `Bearer ${userAToken}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.stats.totalRepairs).toBe(6);
    expect(dashRes.body.data.stats.totalRepairExpenses).toBe(150);
    expect(dashRes.body.data.categoryDistribution.length).toBeGreaterThanOrEqual(1);

    // 5. PDF OCR extraction endpoint works on valid PDF stream
    const pdfPayload = Buffer.from(
      '%PDF-1.4\n(TechStore) Tj\n(Invoice No: PDF-991) Tj\n(Purchase Date: 2026-03-14) Tj\n(Grand Total: $499.00) Tj\n%%EOF'
    );
    const pdfOcrRes = await request(app)
      .post('/api/ocr/parse-invoice')
      .set('Authorization', `Bearer ${userAToken}`)
      .attach('image', pdfPayload, { filename: 'inv.pdf', contentType: 'application/pdf' });
    expect(pdfOcrRes.status).toBe(200);
    expect(pdfOcrRes.body.data.extracted.invoiceNumber).toBe('PDF-991');

    // 6. Family assign validation
    const badAssign = await request(app)
      .post('/api/family/assign')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({});
    expect(badAssign.status).toBe(400);

    // 7. Reset code brute-force lockout & stale JWT invalidation after reset
    const oldTokenBeforeReset = userAToken;
    const f1 = await request(app).post('/api/auth/forgot-password').send({ email: 'alice@example.com' });
    expect(f1.status).toBe(200);
    for (let i = 0; i < 4; i += 1) {
      const badCode = await request(app)
        .post('/api/auth/reset-password')
        .send({ email: 'alice@example.com', code: '000000', newPassword: 'AnotherPass1!' });
      expect(badCode.status).toBe(400);
    }
    const lockRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ email: 'alice@example.com', code: '000000', newPassword: 'AnotherPass1!' });
    expect(lockRes.status).toBe(429);

    const f2 = await request(app).post('/api/auth/forgot-password').send({ email: 'alice@example.com' });
    const resetOk = await request(app).post('/api/auth/reset-password').send({
      email: 'alice@example.com',
      code: f2.body.data.devResetCode,
      newPassword: 'FinalPassword9!',
    });
    expect(resetOk.status).toBe(200);

    const staleReq = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${oldTokenBeforeReset}`);
    expect(staleReq.status).toBe(401);
  });
});
