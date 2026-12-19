import jwttoken from 'jsonwebtoken';
import dotenv from 'dotenv';

dotenv.config();

const getSecretKey = () => process.env.JWT_SECRET;

export const generateToken = (payload) => {
  return jwttoken.sign(payload, getSecretKey(), { expiresIn: '7d' });
};

export const verifyToken = (token) => {
  try {
    return jwttoken.verify(token, getSecretKey());
  } catch (error) {
    return null;
  }
};
