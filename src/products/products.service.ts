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
    if (category && category !== 'ALL') {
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
      throw new NotFoundException();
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
    this.logger.log('Syncing Fruit Junction rich product catalog into database...');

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
            "name": "Cream Chia Paneer Salad",
            "category": "Healthy Salads",
            "price": 249,
            "salePrice": 199,
            "onSale": true,
            "description": "Nutritious fresh paneer tossed with nutrient-rich chia seeds, bell peppers, fresh cucumber and mild dressings.",
            "detailedDescription": "Handcrafted fresh malai paneer cubes combined with organic chia seeds, crunchy bell peppers, garden-fresh cucumber and cherry tomatoes, drizzled with our signature lemon-herb dressing. High in bioavailable protein and essential dietary fiber.",
            "imageUrl": "/images/products/paneer_salad.png",
            "inStock": true,
            "quantity": "250 Gms",
            "preparation": "Prepared fresh upon order with triple-ozonated wash",
            "shelfLife": "Best consumed on the same day",
            "storage": "Keep refrigerated at 4\u00b0C - 8\u00b0C",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "Fresh Paneer cubes, organic Chia seeds, crisp diced Bell Peppers & Cucumbers with zesty Lemon juice dressing.",
            "ingredients": [
                  "Fresh Malai Paneer",
                  "Organic Chia Seeds",
                  "Yellow & Red Bell Peppers",
                  "English Cucumber",
                  "Cherry Tomatoes",
                  "Crisp Iceberg Lettuce",
                  "Lemon Herb Olive Vinaigrette"
            ],
            "keyBenefits": [
                  "Provides 28g pure protein for muscle repair",
                  "Rich in Omega-3 fatty acids from chia seeds",
                  "Strengthens immunity & improves gut health",
                  "Zero added sugars, no artificial dressings",
                  "Low glycemic index, ideal for fitness"
            ]
      },
      {
            "name": "High Protein Rajma Salad (250 Gms)",
            "category": "Healthy Salads",
            "price": 349,
            "salePrice": 289,
            "onSale": true,
            "description": "Wholesome red kidney beans mixed with sweet corn, onions, capsicum and zesty lemon herb dressing.",
            "detailedDescription": "Tender boiled Jammu rajma (kidney beans) gently tossed with golden American sweet corn, purple onions, crunchy capsicum, and fresh coriander leaves in a tangy Himalayan pink salt dressing.",
            "imageUrl": "/images/products/paneer_salad.png",
            "inStock": true,
            "quantity": "250 Gms",
            "preparation": "Gently steamed & tossed fresh upon order",
            "shelfLife": "Best consumed on the same day",
            "storage": "Keep refrigerated at 4\u00b0C - 8\u00b0C",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "Slow-cooked Red Kidney Beans, steamed Sweet Corn, diced Onions & Capsicum infused with fresh Lemon dressing.",
            "ingredients": [
                  "Jammu Red Kidney Beans",
                  "Sweet Corn",
                  "Purple Onions",
                  "Crisp Capsicum",
                  "Fresh Mint & Coriander",
                  "Cold-Pressed Olive Oil",
                  "Lemon Juice Dressing"
            ],
            "keyBenefits": [
                  "High in plant protein & complex slow-burning carbohydrates",
                  "Rich in dietary fiber for sustained all-day energy",
                  "Zero saturated fats, heart-friendly formulation",
                  "Assists in healthy weight management",
                  "100% natural, no preservatives"
            ]
      },
      {
            "name": "Lettuce Paprika Paneer Salad",
            "category": "Healthy Salads",
            "price": 499,
            "salePrice": 349,
            "onSale": true,
            "description": "Crunchy iceberg lettuce topped with marinated paprika grilled cottage cheese cubes and olives.",
            "detailedDescription": "Crisp hand-torn iceberg lettuce topped with marinated Spanish paprika cottage cheese cubes, Kalamata black olives, cucumber ribbons, and a light herb vinaigrette.",
            "imageUrl": "/images/products/paneer_salad.png",
            "inStock": true,
            "quantity": "250 Gms",
            "preparation": "Freshly assembled with organic greens",
            "shelfLife": "Best consumed on the same day",
            "storage": "Keep refrigerated at 4\u00b0C - 8\u00b0C",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "Marinated Paprika Paneer, Iceberg Lettuce, Black Olives, Cucumber slices with Lemon Vinaigrette.",
            "ingredients": [
                  "Fresh Cottage Cheese (Paneer)",
                  "Iceberg Lettuce",
                  "Spanish Smoked Paprika",
                  "Black Spanish Olives",
                  "English Cucumber",
                  "Extra Virgin Olive Oil"
            ],
            "keyBenefits": [
                  "High protein content with low carbohydrates",
                  "Packed with vitamins A, C, and essential minerals",
                  "Zero cholesterol and no synthetic flavor enhancers",
                  "Rich in heart-protective antioxidants from olives",
                  "Light, crunchy and deeply satisfying meal"
            ]
      },
      {
            "name": "Paneer Protein Salad Classic",
            "category": "Healthy Salads",
            "price": 239,
            "salePrice": 189,
            "onSale": true,
            "description": "Fresh malai paneer with diced tomatoes, English cucumbers and a pinch of roasted cumin.",
            "detailedDescription": "Classic Indian fitness salad featuring soft malai cottage cheese cubes, sweet Roma tomatoes, cooling cucumbers, fresh mint sprigs, and a dash of roasted Jeera Himalayan pink salt.",
            "imageUrl": "/images/products/paneer_salad.png",
            "inStock": true,
            "quantity": "250 Gms",
            "preparation": "Chopped & tossed fresh on order",
            "shelfLife": "Best consumed on the same day",
            "storage": "Keep refrigerated at 4\u00b0C - 8\u00b0C",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "Fresh Malai Paneer cubes, juicy Tomatoes, crisp Cucumbers tossed with fresh Mint & Lemon juice.",
            "ingredients": [
                  "Fresh Malai Paneer",
                  "Roma Tomatoes",
                  "English Cucumbers",
                  "Fresh Mint Sprigs",
                  "Roasted Jeera (Cumin)",
                  "Himalayan Rock Salt",
                  "Fresh Lemon Juice"
            ],
            "keyBenefits": [
                  "Wholesome source of calcium & muscle-building protein",
                  "Cumin & mint aid gentle digestion and eliminate bloating",
                  "Hydrating cucumber maintains optimal electrolyte balance",
                  "Free from chemical additives and artificial colors",
                  "Perfect healthy mid-day lunch or post-workout meal"
            ]
      },
      {
            "name": "Creamy Fruit Bowl Deluxe",
            "category": "Fresh Fruit Bowls",
            "price": 299,
            "salePrice": 249,
            "onSale": true,
            "description": "A vibrant medley of seasonal fresh fruits with light honey-yogurt and pomegranate seeds.",
            "detailedDescription": "A chef-curated selection of fresh Washington apples, ripe Alphonso mangoes, New Zealand kiwis, sweet banana, and ruby red pomegranate arils tossed in light organic Greek honey-yogurt.",
            "imageUrl": "/images/products/creamy_fruit_bowl.png",
            "inStock": true,
            "quantity": "350 Gms",
            "preparation": "Freshly diced on order, triple-ozonated wash",
            "shelfLife": "Best consumed within 6 hours",
            "storage": "Keep refrigerated at 4\u00b0C - 8\u00b0C",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "Mixed Fresh Fruits: Apple, Mango, Kiwi, Pomegranate, Banana blended with light Honey-Yogurt.",
            "ingredients": [
                  "Washington Red Apples",
                  "Alphonso Mango",
                  "Zespri Green Kiwi",
                  "Pomegranate Arils",
                  "Robusta Banana",
                  "Probiotic Greek Yogurt",
                  "Wildflower Honey"
            ],
            "keyBenefits": [
                  "High in Vitamin C, potassium & essential antioxidants",
                  "Probiotics in Greek yogurt promote peak gut health",
                  "Natural energy booster without refined sugar spikes",
                  "Zero artificial syrups or preservatives",
                  "Daily recommended fruit intake in one delicious bowl"
            ]
      },
      {
            "name": "Exotic Fruit Mix Bowl",
            "category": "Fresh Fruit Bowls",
            "price": 279,
            "salePrice": 219,
            "onSale": true,
            "description": "Hand-picked kiwi, dragon fruit, blueberries, red grapes, and crisp Washington apples.",
            "detailedDescription": "Premium international exotic fruit medley featuring superfood blueberries, pink dragon fruit slices, tangy kiwifruit, seedless red globe grapes, and crisp Washington red apples topped with chia seeds.",
            "imageUrl": "/images/products/fruit_salad_classic.png",
            "inStock": true,
            "quantity": "300 Gms",
            "preparation": "Cold-washed and sliced fresh upon receipt of order",
            "shelfLife": "Best consumed on the same day",
            "storage": "Keep refrigerated at 4\u00b0C - 8\u00b0C",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "Exotic Mixed Fruits: Dragon Fruit, Blueberries, Kiwi, Red Grapes, Washington Apple & Chia sprinkles.",
            "ingredients": [
                  "Pink Dragon Fruit",
                  "Imported Blueberries",
                  "Zespri Kiwifruit",
                  "Red Globe Grapes",
                  "Crisp Washington Apple",
                  "Roasted Chia Seeds"
            ],
            "keyBenefits": [
                  "Rich in anthocyanins and flavonoids for glowing skin",
                  "Powerful natural cellular detoxifier",
                  "Boosts vitality and mental alertness naturally",
                  "Zero added sugars, syrups, or preservatives",
                  "100% whole fresh fruit nutrition"
            ]
      },
      {
            "name": "Tropical Mango Fruit Bowl",
            "category": "Fresh Fruit Bowls",
            "price": 259,
            "salePrice": 209,
            "onSale": true,
            "description": "Freshly diced Alphonso mangoes, pineapple slices, ripe papaya and roasted chia sprinkles.",
            "detailedDescription": "Sun-ripened Alphonso mangoes, Queen pineapple, honey papaya, and watermelon chunks garnished with fresh mint leaves and roasted chia seeds.",
            "imageUrl": "/images/products/tropical_fruit_bowl.png",
            "inStock": true,
            "quantity": "350 Gms",
            "preparation": "Triple ozonated wash, freshly hand-diced",
            "shelfLife": "Best consumed on the same day",
            "storage": "Keep refrigerated at 4\u00b0C - 8\u00b0C",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "Tropical Fruits: Alphonso Mango, Pineapple, Papaya, Watermelon with Mint & Chia seeds.",
            "ingredients": [
                  "Alphonso Mango",
                  "Sweet Queen Pineapple",
                  "Honey Dew Papaya",
                  "Juicy Watermelon",
                  "Roasted Chia Seeds",
                  "Fresh Mint"
            ],
            "keyBenefits": [
                  "Enzymes like bromelain & papain facilitate smooth digestion",
                  "Rich in Beta-Carotene for superior eye health & immunity",
                  "Super-hydrating natural electrolyte replenish",
                  "Pure fruit sugars provide sustained clean energy",
                  "No added preservatives or chemicals"
            ]
      },
      {
            "name": "Nutritious Sprout Salad",
            "category": "Healthy Sprouts",
            "price": 219,
            "salePrice": 169,
            "onSale": true,
            "description": "Fresh sprouted green moong and black chana tossed with crunchy cucumber, tomatoes and tangy lemon.",
            "detailedDescription": "Live active sprouted organic green gram (moong) and desi black chickpeas (kala chana) blended with crunchy diced cucumbers, fresh tomatoes, pomegranate arils, and a squeeze of fresh yellow lemon with rock salt.",
            "imageUrl": "/images/products/sprout_salad.png",
            "inStock": true,
            "quantity": "250 Gms",
            "preparation": "Living sprouted legumes, ozonated rinse, freshly mixed",
            "shelfLife": "Best consumed on the same day",
            "storage": "Keep refrigerated at 4\u00b0C - 8\u00b0C",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "Mixed Sprouts: Green Moong & Kala Chana sprouts, diced Cucumber, Tomatoes, Pomegranate & fresh Lemon juice.",
            "ingredients": [
                  "Sprouted Green Moong",
                  "Sprouted Desi Kala Chana",
                  "English Cucumber",
                  "Roma Tomatoes",
                  "Pomegranate Arils",
                  "Fresh Lemon Juice",
                  "Himalayan Pink Rock Salt"
            ],
            "keyBenefits": [
                  "Sprouting increases nutrient absorption and enzymes by 300%",
                  "High plant protein and active living chlorophyll",
                  "Assists healthy digestion and regular bowel movements",
                  "Zero cholesterol and heart-friendly",
                  "Natural stamina booster for fitness lovers"
            ]
      },
      {
            "name": "Loki Mint Detox Juice \u2013 300 ML",
            "category": "Detox & Wellness Drinks",
            "price": 129,
            "salePrice": 99,
            "onSale": true,
            "description": "Cold-pressed bottle gourd infused with garden fresh mint, ginger, and lemon for natural cleansing.",
            "detailedDescription": "Cold-pressed tender bottle gourd (lauki) juice combined with organic spearmint, ginger root, and yellow lemon with pink Himalayan rock salt. 100% raw, unpasteurized, zero added water or sugar.",
            "imageUrl": "/images/products/amla_anar_juice.png",
            "inStock": true,
            "quantity": "300 ML",
            "preparation": "Cold-pressed on order, unpasteurized, raw",
            "shelfLife": "Best consumed within 12 hours",
            "storage": "Keep refrigerated below 6\u00b0C",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "Cold-Pressed Juices: Bottle Gourd (Lauki), Fresh Mint extract, Ginger root juice & Lemon juice.",
            "ingredients": [
                  "Tender Bottle Gourd (Lauki)",
                  "Garden Fresh Peppermint",
                  "Fresh Ginger Root",
                  "Yellow Organic Lemon",
                  "Himalayan Pink Rock Salt"
            ],
            "keyBenefits": [
                  "Alkalizes body pH and eliminates morning acidity",
                  "Natural liver & kidney gentle detoxifier",
                  "Promotes clean glowing skin and reduces inflammation",
                  "Very low calorie with high hydration",
                  "No added sugar, water, or preservatives"
            ]
      },
      {
            "name": "Amla Anar Detox Juice \u2013 300 ML",
            "category": "Detox & Wellness Drinks",
            "price": 149,
            "salePrice": 129,
            "onSale": true,
            "description": "Immunity-boosting Indian gooseberry paired with antioxidant-rich pomegranate juice.",
            "detailedDescription": "A powerful wellness elixir blending vitamin C-dense wild organic amla (Indian gooseberry) with cold-pressed sweet pomegranate arils and a hint of fresh ginger. Rich in protective polyphenols.",
            "imageUrl": "/images/products/amla_anar_juice.png",
            "inStock": true,
            "quantity": "300 ML",
            "preparation": "Cold-pressed, freshly made upon order",
            "shelfLife": "Best consumed on the same day",
            "storage": "Keep refrigerated below 6\u00b0C",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "Fresh Cold-Pressed Juices: Pure Indian Amla (Gooseberry) and Ruby Pomegranate (Anar) with Ginger hint.",
            "ingredients": [
                  "Wild Organic Amla (Indian Gooseberry)",
                  "Ruby Red Pomegranate (Anar)",
                  "Fresh Ginger Root",
                  "Black Salt Pinch"
            ],
            "keyBenefits": [
                  "Massive natural dose of Vitamin C for peak immunity",
                  "High in punicalagins & heart-protective antioxidants",
                  "Supports iron absorption and boosts hemoglobin naturally",
                  "Zero sugar, zero water, zero chemicals",
                  "Weekly & monthly subscription available"
            ]
      },
      {
            "name": "Lemon Mint Green Cooler \u2013 300 ML",
            "category": "Detox & Wellness Drinks",
            "price": 109,
            "salePrice": 89,
            "onSale": true,
            "description": "Zesty organic lemon juice cold-blended with peppermint, cucumber, and pink Himalayan salt.",
            "detailedDescription": "Crisp green cucumber juice cold-blended with invigorating peppermint leaves, freshly squeezed zesty lemon juice, and pink Himalayan mineral salt for instant natural revitalization.",
            "imageUrl": "/images/products/orange_juice.png",
            "inStock": true,
            "quantity": "300 ML",
            "preparation": "Cold-pressed fresh on order",
            "shelfLife": "Best consumed on the same day",
            "storage": "Keep refrigerated below 6\u00b0C",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "Juices Mixed: English Cucumber juice, organic Peppermint extract, Lemon juice with coconut essence.",
            "ingredients": [
                  "Organic Field Cucumbers",
                  "Fresh Peppermint Leaves",
                  "Yellow Lemon Juice",
                  "Himalayan Pink Salt",
                  "Tender Coconut Splash"
            ],
            "keyBenefits": [
                  "Rapid hydration and natural body cooling",
                  "Soothes digestive tract and clears skin",
                  "Replenishes natural electrolytes after workout",
                  "Zero added sugars, no artificial flavors",
                  "100% raw and invigorating"
            ]
      },
      {
            "name": "Carrot Beet Ginger Detox \u2013 300 ML",
            "category": "Detox & Wellness Drinks",
            "price": 139,
            "salePrice": 119,
            "onSale": true,
            "description": "Root vegetable booster with fresh carrots, ruby red beets, and a spicy kick of ginger.",
            "detailedDescription": "Earthy ruby red beetroot and sweet farm carrots cold pressed together with a spicy kick of fresh ginger root and a dash of lemon juice. The ultimate stamina and oxygenation tonic.",
            "imageUrl": "/images/products/pomegranate_juice.png",
            "inStock": true,
            "quantity": "300 ML",
            "preparation": "Cold-pressed on order, no water added",
            "shelfLife": "Best consumed on the same day",
            "storage": "Keep refrigerated below 6\u00b0C",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "Cold-Pressed Juices: Farm Carrots, Ruby Beetroot, fresh Ginger root & Lemon juice.",
            "ingredients": [
                  "Sweet Farm Carrots",
                  "Deep Ruby Beetroot",
                  "Fresh Ginger Root",
                  "Yellow Lemon Juice"
            ],
            "keyBenefits": [
                  "High in natural dietary nitrates to enhance stamina & circulation",
                  "Purifies blood and revitalizes liver function",
                  "High in Vitamin A for sharp vision and cellular rejuvenation",
                  "Zero added sugar, 100% natural root vegetable goodness",
                  "Made fresh daily on cold-press extractors"
            ]
      },
      {
            "name": "Pure Cold Pressed Orange Juice",
            "category": "Fresh & Healthy Juices",
            "price": 149,
            "salePrice": 129,
            "onSale": true,
            "description": "100% natural, freshly squeezed Nagpur oranges with pulp. No added sugar or preservatives.",
            "detailedDescription": "Pure handpicked Nagpur oranges cold-pressed with their natural fiber pulp intact. Naturally sweet, tangy, and refreshing with zero water, zero sugar, and no additives.",
            "imageUrl": "/images/products/orange_juice.png",
            "inStock": true,
            "quantity": "300 ML",
            "preparation": "Cold pressed fresh on order",
            "shelfLife": "Best consumed on the same day",
            "storage": "Keep refrigerated below 6\u00b0C",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "100% Pure Nagpur Orange juice cold-pressed with natural pulp. Nothing else added.",
            "ingredients": [
                  "100% Pure Nagpur Mandarin Oranges",
                  "Natural Orange Citrus Pulp"
            ],
            "keyBenefits": [
                  "100% Daily Value of natural Vitamin C per bottle",
                  "Rich in citrus bioflavonoids for vibrant immunity",
                  "Promotes collagen synthesis for youthful skin",
                  "Zero added water, sugar, or preservatives",
                  "Never pasteurized or heated \u2014 raw living enzymes"
            ]
      },
      {
            "name": "Watermelon Fresh Juice \u2013 300 ML",
            "category": "Fresh & Healthy Juices",
            "price": 119,
            "salePrice": 99,
            "onSale": true,
            "description": "Hydrating, naturally sweet Indian watermelons cold pressed fresh on order.",
            "detailedDescription": "Cold-pressed juicy red watermelon with a hint of fresh yellow lemon and garden mint. Packed with natural lycopene and l-citrulline for deep hydration and recovery.",
            "imageUrl": "/images/products/watermelon_juice.png",
            "inStock": true,
            "quantity": "300 ML",
            "preparation": "Cold-pressed fresh upon order",
            "shelfLife": "Best consumed on the same day",
            "storage": "Keep refrigerated below 6\u00b0C",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "Pure Cold-Pressed Watermelon juice with Lemon splash and fresh Mint.",
            "ingredients": [
                  "Ripe Indian Watermelon",
                  "Yellow Lemon",
                  "Fresh Mint Sprig"
            ],
            "keyBenefits": [
                  "92% water content for immediate cellular hydration",
                  "L-Citrulline relieves muscle soreness after physical activity",
                  "Rich in lycopene, a potent anti-aging antioxidant",
                  "Zero added sugar, pure natural watermelon sweetness",
                  "Fast delivered in kolkata"
            ]
      },
      {
            "name": "Fresh Pomegranate Juice \u2013 300 ML",
            "category": "Fresh & Healthy Juices",
            "price": 179,
            "salePrice": 149,
            "onSale": true,
            "description": "Ruby red arils pressed pure for heart health and glowing vitality. Zero water added.",
            "detailedDescription": "100% pure ruby red pomegranate juice cold-pressed from premium Maharashtra anar arils. Zero water dilution, zero sugar added, zero preservatives.",
            "imageUrl": "/images/products/pomegranate_juice.png",
            "inStock": true,
            "quantity": "300 ML",
            "preparation": "Cold-pressed on order, unpasteurized",
            "shelfLife": "Best consumed on the same day",
            "storage": "Keep refrigerated below 6\u00b0C",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "100% Cold-Pressed Pure Pomegranate juice with zero dilution.",
            "ingredients": [
                  "100% Pure Ruby Red Pomegranate Arils (Anar)"
            ],
            "keyBenefits": [
                  "3x higher antioxidant potency than green tea",
                  "Protects cardiovascular arteries & supports healthy blood pressure",
                  "Improves gut microbiome and reduces systemic inflammation",
                  "Zero added sugars, no artificial preservatives",
                  "Weekly & monthly subscriptions available"
            ]
      },
      {
            "name": "Wild Berry Blast Smoothie",
            "category": "Fresh & Healthy Juices",
            "price": 189,
            "salePrice": 159,
            "onSale": true,
            "description": "Strawberries, blueberries, cranberries blended with rich Greek yogurt and wildflower honey.",
            "detailedDescription": "A luscious super-smoothie blending imported wild blueberries, sweet Mahabaleshwar strawberries, tart cranberries, creamy probiotic Greek yogurt, chilled almond milk, and wildflower honey.",
            "imageUrl": "/images/products/berry_smoothie.png",
            "inStock": true,
            "quantity": "350 ML",
            "preparation": "Blended fresh on order",
            "shelfLife": "Best consumed on the same day",
            "storage": "Keep chilled below 6\u00b0C",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "Mixed Berries: Blueberries, Strawberries, Cranberries blended with Greek Yogurt & Honey.",
            "ingredients": [
                  "Wild Blueberries",
                  "Fresh Strawberries",
                  "Cranberries",
                  "Greek Yogurt",
                  "Almond Milk",
                  "Wildflower Honey",
                  "Chia Seeds"
            ],
            "keyBenefits": [
                  "Supercharged with brain-boosting berry polyphenols",
                  "Supports gut flora with active live probiotic cultures",
                  "Provides natural clean satiety without refined carbohydrates",
                  "Zero artificial syrups or added food colors",
                  "Made fresh to order with real fruit"
            ]
      },
      {
            "name": "Royal Dry Fruits & Nuts Bowl",
            "category": "Healthy Dry Fruits & Nuts",
            "price": 349,
            "salePrice": 299,
            "onSale": true,
            "description": "Handpicked California almonds, Kashmiri walnuts, Afghan raisins, and cashew nuts.",
            "detailedDescription": "A premium luxury assortment of slow-roasted California almonds, organic Kashmiri snow walnuts, jumbo Cashew nuts, seedless Afghan green raisins, and dried Turkish apricots.",
            "imageUrl": "/images/products/exotic_fruit_mix.png",
            "inStock": true,
            "quantity": "200 Gms",
            "preparation": "Hand-sorted and vacuum packed fresh daily",
            "shelfLife": "90 days from packing",
            "storage": "Store in cool dry place or airtight container",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "Mixed Dry Fruits & Nuts: Almonds, Walnuts, Cashews, Green Raisins, Dried Apricots.",
            "ingredients": [
                  "California Almonds",
                  "Kashmiri Snow Walnuts",
                  "Jumbo Cashew Nuts",
                  "Afghan Green Raisins",
                  "Turkish Dried Apricots"
            ],
            "keyBenefits": [
                  "High in brain-boosting ALA Omega-3 fatty acids",
                  "Rich in Vitamin E for cellular defense & radiant skin",
                  "Portion-controlled smart healthy snacking",
                  "Zero added sodium, zero trans fats, zero sugar",
                  "Airtight vacuum sealed freshness"
            ]
      },
      {
            "name": "Superfood 7-Seeds Blend",
            "category": "Healthy Seeds",
            "price": 249,
            "salePrice": 199,
            "onSale": true,
            "description": "Organic roasted chia, flax, pumpkin, sunflower, watermelon, sesame seeds and hemp hearts.",
            "detailedDescription": "Nutrient-dense powerhouse mix containing seven roasted superfood seeds: raw chia seeds, golden flax seeds, crunchy pumpkin pepitas, sunflower seeds, watermelon seeds, white sesame seeds, and hemp hearts.",
            "imageUrl": "/images/products/exotic_fruit_mix.png",
            "inStock": true,
            "quantity": "200 Gms",
            "preparation": "Lightly roasted with zero oils",
            "shelfLife": "90 days from packing",
            "storage": "Store in cool, dry place",
            "delivery": "Fast delivered in kolkata",
            "mixedFruitsAndJuice": "7-Seeds Superfood Mix: Chia, Flax, Pumpkin, Sunflower, Watermelon, Sesame seeds & Hemp hearts.",
            "ingredients": [
                  "Raw Chia Seeds",
                  "Golden Flax Seeds",
                  "Pumpkin Seeds (Pepitas)",
                  "Sunflower Seeds",
                  "Watermelon Seeds",
                  "Sesame Seeds",
                  "Hemp Hearts"
            ],
            "keyBenefits": [
                  "Concentrated source of Zinc, Magnesium, and Plant Protein",
                  "Promotes balanced hormones and cardiovascular wellness",
                  "High fiber supports optimal digestive motility",
                  "Zero added salt, sugar, or synthetic preservatives",
                  "Great as standalone snack or oatmeal/salad topper"
            ]
      }
];

    for (const item of initialProducts) {
      const existing = await this.productRepository.findOne({ where: { name: item.name } });
      if (existing) {
        // Upgrade existing product with rich catalog details if missing or default
        let shouldUpdate = false;
        if (!existing.detailedDescription && item.detailedDescription) {
          existing.detailedDescription = item.detailedDescription;
          shouldUpdate = true;
        }
        if (!existing.mixedFruitsAndJuice && item.mixedFruitsAndJuice) {
          existing.mixedFruitsAndJuice = item.mixedFruitsAndJuice;
          shouldUpdate = true;
        }
        if ((!existing.ingredients || existing.ingredients.length === 0) && item.ingredients) {
          existing.ingredients = item.ingredients;
          shouldUpdate = true;
        }
        if ((!existing.keyBenefits || existing.keyBenefits.length === 0) && item.keyBenefits) {
          existing.keyBenefits = item.keyBenefits;
          shouldUpdate = true;
        }
        if (!existing.quantity && item.quantity) {
          existing.quantity = item.quantity;
          shouldUpdate = true;
        }
        if (!existing.preparation && item.preparation) {
          existing.preparation = item.preparation;
          shouldUpdate = true;
        }
        if (!existing.shelfLife && item.shelfLife) {
          existing.shelfLife = item.shelfLife;
          shouldUpdate = true;
        }
        if (!existing.storage && item.storage) {
          existing.storage = item.storage;
          shouldUpdate = true;
        }
        if (!existing.delivery && item.delivery) {
          existing.delivery = item.delivery;
          shouldUpdate = true;
        }
        if (existing.onSale === undefined && item.onSale !== undefined) {
          existing.onSale = item.onSale;
          shouldUpdate = true;
        }
        if (shouldUpdate) {
          await this.productRepository.save(existing);
        }
      } else {
        const newProduct = this.productRepository.create(item);
        await this.productRepository.save(newProduct);
      }
    }

    this.logger.log('Product catalog synced successfully.');
  }
}
