import fs from 'fs';
import path from 'path';
import { generateOpenApiDocument } from '../docs/openapi';

const openApiDoc = generateOpenApiDocument();
const jsonString = JSON.stringify(openApiDoc, null, 2);

const rootOutputPath = path.join(__dirname, '../../openapi.json');
const publicOutputPath = path.join(__dirname, '../../public/openapi.json');

fs.writeFileSync(rootOutputPath, jsonString, 'utf-8');
console.log(`✅ Static OpenAPI JSON generated: ${rootOutputPath}`);

const publicDir = path.dirname(publicOutputPath);
if (!fs.existsSync(publicDir)) {
  fs.mkdirSync(publicDir, { recursive: true });
}
fs.writeFileSync(publicOutputPath, jsonString, 'utf-8');
console.log(`✅ Static OpenAPI JSON copied to public: ${publicOutputPath}`);
