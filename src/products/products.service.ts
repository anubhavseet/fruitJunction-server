import { Injectable, NotFoundException, OnModuleInit, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Product } from './entities/product.entity';
import { CreateProductInput } from './dto/create-product.input';
import { UpdateProductInput } from './dto/update-product.input';

@Injectable()
export class ProductsService implements OnModuleInit {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
  ) { }

  async onModuleInit() {
    await this.seedInitialData();
  }

  async create(createProductInput: CreateProductInput): Promise<Product> {
    const product = this.productRepository.create(createProductInput);
    return await this.productRepository.save(product);
  }

  async findAll(category?: string): Promise<Product[]> {
    if (category) {
      return await this.productRepository.find({
        where: { category },
        order: { id: 'ASC' },
      });
    }
    return await this.productRepository.find({
      order: { id: 'ASC' },
    });
  }

  async findOne(id: number): Promise<Product> {
    const product = await this.productRepository.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException(`Product #${id} not found`);
    }
    return product;
  }

  async update(id: number, updateProductInput: UpdateProductInput): Promise<Product> {
    const product = await this.findOne(id);
    Object.assign(product, updateProductInput);
    return await this.productRepository.save(product);
  }

  async remove(id: number): Promise<boolean> {
    const product = await this.findOne(id);
    await this.productRepository.remove(product);
    return true;
  }

  private async seedInitialData() {
    this.logger.log('Aligning Fruit Junction product categories to standard 7 categories...');

    const categoryMapping: Record<string, string> = {
      'Paneer Based Protein Salad': 'Healthy Salads',
      'Fresh Mixed Fruit Salad': 'Fresh Fruit Bowls',
      'Healthy Detox Juices': 'Detox & Wellness Drinks',
      'Fresh Fruit Juices': 'Fresh & Healthy Juices',
      'Fresh Fruit Smoothies': 'Fresh & Healthy Juices',
    };

    // Update any existing products with legacy category names
    for (const [oldCat, newCat] of Object.entries(categoryMapping)) {
      await this.productRepository.update({ category: oldCat }, { category: newCat });
    }

    const initialProducts: Partial<Product>[] = [
      {
        name: 'Cream Chia Paneer Salad',
        description: 'Nutritious fresh paneer tossed with nutrient-rich chia seeds, bell peppers and mild dressings.',
        price: 249,
        salePrice: 199,
        category: 'Healthy Salads',
        imageUrl: '/images/products/paneer_salad.png',
        inStock: true,
      },
      {
        name: 'High Protein Rajma Salad (250 Gms)',
        description: 'Wholesome red kidney beans mixed with sweet corn, onions, capsicum and zesty lemon herb dressing.',
        price: 349,
        salePrice: 289,
        category: 'Healthy Salads',
        imageUrl: '/images/products/paneer_salad.png',
        inStock: true,
      },
      {
        name: 'Lettuce Paprika Paneer Salad',
        description: 'Crunchy iceberg lettuce topped with marinated paprika grilled cottage cheese cubes and olives.',
        price: 499,
        salePrice: 349,
        category: 'Healthy Salads',
        imageUrl: '/images/products/paneer_salad.png',
        inStock: true,
      },
      {
        name: 'Paneer Protein Salad Classic',
        description: 'Fresh malai paneer with diced tomatoes, English cucumbers and a pinch of roasted cumin.',
        price: 239,
        salePrice: 189,
        category: 'Healthy Salads',
        imageUrl: '/images/products/paneer_salad.png',
        inStock: true,
      },
      {
        name: 'Creamy Fruit Bowl Deluxe',
        description: 'A vibrant medley of seasonal fresh fruits with light honey-yogurt and pomegranate seeds.',
        price: 299,
        salePrice: 249,
        category: 'Fresh Fruit Bowls',
        imageUrl: '/images/products/creamy_fruit_bowl.png',
        inStock: true,
      },
      {
        name: 'Exotic Fruit Mix Bowl',
        description: 'Hand-picked kiwi, dragon fruit, blueberries, red grapes, and crisp Washington apples.',
        price: 279,
        salePrice: 219,
        category: 'Fresh Fruit Bowls',
        imageUrl: '/images/products/fruit_salad_classic.png',
        inStock: true,
      },
      {
        name: 'Tropical Mango Fruit Bowl',
        description: 'Freshly diced Alphonso mangoes, pineapple slices, ripe papaya and roasted chia sprinkles.',
        price: 259,
        salePrice: 209,
        category: 'Fresh Fruit Bowls',
        imageUrl: '/images/products/tropical_fruit_bowl.png',
        inStock: true,
      },
      {
        name: 'Seasonal Citrus Bowl',
        description: 'Refreshing sweet lime segments, Nagpur oranges, mint leaves, and a dash of black salt.',
        price: 219,
        salePrice: 179,
        category: 'Fresh Fruit Bowls',
        imageUrl: '/images/products/seasonal_fruit_mix.png',
        inStock: true,
      },
      {
        name: 'Loki Mint Detox Juice – 300 ML',
        description: 'Cold-pressed bottle gourd infused with garden fresh mint, ginger, and lemon for natural cleansing.',
        price: 129,
        salePrice: 99,
        category: 'Detox & Wellness Drinks',
        imageUrl: '/images/products/green_detox_juice.png',
        inStock: true,
      },
      {
        name: 'Amla Anar Detox Juice – 300 ML',
        description: 'Immunity-boosting Indian gooseberry paired with antioxidant-rich pomegranate juice.',
        price: 149,
        salePrice: 129,
        category: 'Detox & Wellness Drinks',
        imageUrl: '/images/products/amla_anar_juice.png',
        inStock: true,
      },
      {
        name: 'Lemon Mint Green Cooler – 300 ML',
        description: 'Zesty organic lemon juice cold-blended with peppermint, cucumber, and pink Himalayan salt.',
        price: 109,
        salePrice: 89,
        category: 'Detox & Wellness Drinks',
        imageUrl: '/images/products/orange_juice.png',
        inStock: true,
      },
      {
        name: 'Carrot Beet Ginger Detox – 300 ML',
        description: 'Root vegetable booster with fresh carrots, ruby red beets, and a spicy kick of ginger.',
        price: 139,
        salePrice: 119,
        category: 'Detox & Wellness Drinks',
        imageUrl: '/images/products/pomegranate_juice.png',
        inStock: true,
      },
      {
        name: 'Pure Cold Pressed Orange Juice',
        description: '100% natural, freshly squeezed Nagpur oranges with pulp. No added sugar or preservatives.',
        price: 149,
        salePrice: 129,
        category: 'Fresh & Healthy Juices',
        imageUrl: '/images/products/orange_juice.png',
        inStock: true,
      },
      {
        name: 'Watermelon Fresh Juice – 300 ML',
        description: 'Hydrating, naturally sweet Indian watermelons cold pressed fresh on order.',
        price: 119,
        salePrice: 99,
        category: 'Fresh & Healthy Juices',
        imageUrl: '/images/products/watermelon_juice.png',
        inStock: true,
      },
      {
        name: 'Fresh Pomegranate Juice – 300 ML',
        description: 'Ruby red arils pressed pure for heart health and glowing vitality. Zero water added.',
        price: 179,
        salePrice: 149,
        category: 'Fresh & Healthy Juices',
        imageUrl: '/images/products/pomegranate_juice.png',
        inStock: true,
      },
      {
        name: 'Wild Berry Blast Smoothie',
        description: 'Strawberries, blueberries, cranberries blended with rich Greek yogurt and wildflower honey.',
        price: 189,
        salePrice: 159,
        category: 'Fresh & Healthy Juices',
        imageUrl: '/images/products/berry_smoothie.png',
        inStock: true,
      },
      {
        name: 'Nutritious Sprout Salad',
        description: 'Fresh sprouted green moong and black chana tossed with crunchy cucumber, tomatoes and tangy lemon.',
        price: 219,
        salePrice: 169,
        category: 'Healthy Sprouts',
        imageUrl: '/images/products/sprout_salad.png',
        inStock: true,
      },
      {
        name: 'Royal Dry Fruits & Nuts Bowl',
        description: 'Handpicked California almonds, Kashmiri walnuts, Afghan raisins, and cashew nuts.',
        price: 349,
        salePrice: 299,
        category: 'Healthy Dry Fruits & Nuts',
        imageUrl: '/images/products/exotic_fruit_mix.png',
        inStock: true,
      },
      {
        name: 'Superfood 7-Seeds Blend',
        description: 'Organic roasted chia, flax, pumpkin, sunflower, watermelon, sesame seeds and hemp hearts.',
        price: 249,
        salePrice: 199,
        category: 'Healthy Seeds',
        imageUrl: '/images/products/exotic_fruit_mix.png',
        inStock: true,
      },
    ];

    for (const item of initialProducts) {
      const exists = await this.productRepository.findOne({ where: { name: item.name } });
      if (!exists) {
        await this.productRepository.save(this.productRepository.create(item));
      } else if (exists.category !== item.category) {
        exists.category = item.category!;
        await this.productRepository.save(exists);
      }
    }
    this.logger.log(`Ensured starter products are seeded and categorized.`);
  }
}
