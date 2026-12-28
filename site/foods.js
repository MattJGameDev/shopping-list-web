// The same data as the Android app (Section.kt, SectionClassifier.kt and OpenFoodFacts.kt).

/** Supermarket sections, in the order you'd usually walk them. Ids are saved on phones, so never rename them. */
export const SECTIONS = [
  { id: 'PRODUCE', label: 'Fruit & Veg', color: '#4C9A2A' },
  { id: 'BAKERY', label: 'Bakery', color: '#C98A2B' },
  { id: 'MEAT', label: 'Meat & Poultry', color: '#C8443C' },
  { id: 'FISH', label: 'Fish & Seafood', color: '#2F86A6' },
  { id: 'DAIRY', label: 'Dairy & Eggs', color: '#E0B31E' },
  { id: 'CHILLED', label: 'Chilled', color: '#4FA8B8' },
  { id: 'TINS', label: 'Tins & Jars', color: '#8A6F5A' },
  { id: 'SAUCES', label: 'Sauces & Condiments', color: '#B5482A' },
  { id: 'PASTA_RICE', label: 'Pasta, Rice & Noodles', color: '#D9A05B' },
  { id: 'SOUPS', label: 'Soups & Meal Kits', color: '#CF6A32' },
  { id: 'BAKING', label: 'Oils, Herbs & Baking', color: '#7E8B3A' },
  { id: 'BREAKFAST', label: 'Cereal & Spreads', color: '#B9772E' },
  { id: 'SNACKS', label: 'Snacks & Sweets', color: '#B4559B' },
  { id: 'HOT_DRINKS', label: 'Tea & Coffee', color: '#6F4A34' },
  { id: 'DRINKS', label: 'Soft Drinks', color: '#3E78C9' },
  { id: 'ALCOHOL', label: 'Beer, Wine & Spirits', color: '#7A2F55' },
  { id: 'FROZEN', label: 'Frozen', color: '#5B8DEF' },
  { id: 'HOUSEHOLD', label: 'Household', color: '#5F7480' },
  { id: 'TOILETRIES', label: 'Toiletries & Health', color: '#7B62C4' },
  { id: 'BABY', label: 'Baby', color: '#DB7FA3' },
  { id: 'PETS', label: 'Pets', color: '#94714A' },
  { id: 'OTHER', label: 'Other', color: '#8A8F94' },
];

/** Foods the app can place by itself, with no signal. */
export const FOODS = {
  PRODUCE: `
    apple, banana, orange, satsuma, clementine, tangerine, easy peeler, lemon, lime, grapefruit, pear, peach,
    nectarine, plum, apricot, cherry, grape, strawberry, raspberry, blueberry, blackberry, berry, cranberry,
    melon, watermelon, pineapple, mango, papaya, kiwi, pomegranate, passion fruit, fig, avocado, rhubarb, fruit,
    potato, sweet potato, new potato, baking potato, jacket potato, onion, spring onion, red onion, shallot,
    garlic, ginger, carrot, parsnip, swede, turnip, beetroot, radish, celeriac, celery, cucumber, lettuce,
    iceberg, rocket, spinach, kale, cabbage, savoy, spring greens, pak choi, chard, watercress, cress, salad,
    tomato, cherry tomato, red pepper, green pepper, yellow pepper, orange pepper, bell pepper,
    sweet pepper, mixed peppers, peppers, pointed pepper, chilli, red chilli, green chilli, fresh chilli,
    jalapeno, broccoli, tenderstem, cauliflower, courgette, aubergine, squash, butternut, pumpkin, leek,
    mushroom, asparagus, green bean, runner bean, fine bean, broad bean, pea, sugar snap, mangetout, sweetcorn,
    corn on the cob, corn cob, baby corn, bean sprout, beansprout, sprout, brussels sprout, artichoke, fennel,
    okra, veg, vegetable, stir fry veg, basil, coriander, parsley, mint, dill, chive, fresh thyme,
    fresh rosemary, fresh sage, fresh herbs, lemongrass, flowers, houseplant
  `,
  BAKERY: `
    bread, loaf, sourdough, baguette, ciabatta, focaccia, roll, bread roll, bap, bun, burger bun, hot dog roll,
    brioche, bagel, muffin, english muffin, crumpet, teacake, scone, croissant, pain au chocolat, pastry,
    danish, doughnut, donut, wrap, tortilla, tortilla wrap, pitta, pitta bread, naan, garlic naan, chapati,
    flatbread, pancake, waffle, cake, birthday cake, malt loaf, hot cross bun, garlic bread
  `,
  MEAT: `
    meat, chicken, breast, thigh, drumstick, chicken wing, wings, turkey, duck, goose, gammon, ham, bacon,
    pancetta, lardons, sausage, chipolata, chorizo, salami, pepperoni, prosciutto, parma ham, beef, steak,
    mince, minced beef, lamb, pork, veal, venison, liver, kidney, burger, meatball, brisket, joint, roast beef,
    chop, lamb shank, ribs, black pudding, corned beef slices, cooked meat, pastrami, rump, sirloin, ribeye,
    pigs in blankets, gammon joint, stewing steak, kebab
  `,
  FISH: `
    fish, salmon, smoked salmon, cod, haddock, tuna steak, mackerel, trout, sea bass, seabass, plaice, sole,
    kipper, prawn, king prawn, shrimp, crab, crabstick, lobster, mussel, scallop, squid, calamari, seafood
  `,
  DAIRY: `
    milk, semi skimmed, semi skimmed milk, skimmed milk, whole milk, oat milk, almond milk, soya milk, soy milk, buttermilk,
    cream, double cream, single cream, whipping cream, clotted cream, sour cream, soured cream, creme fraiche,
    butter, unsalted butter, margarine, marg, spreadable, lurpak, flora, cheese, cheddar, mozzarella, parmesan,
    parmigiano, grana padano, feta, halloumi, brie, camembert, stilton, blue cheese, cream cheese,
    philadelphia, cottage cheese, goats cheese, ricotta, mascarpone, red leicester, gouda, edam, babybel,
    cheesestring, dairylea, gruyere, emmental, paneer, yoghurt, yogurt, greek yoghurt, greek yogurt, skyr,
    fromage frais, petit filous, egg
  `,
  CHILLED: `
    hummus, houmous, coleslaw, potato salad, guacamole, tzatziki, taramasalata, dip, ready meal, lasagne ready meal,
    quiche, pork pie, scotch egg, sausage roll, pasty, pie, sandwich, sushi, tofu, tempeh, quorn, pizza,
    fresh pasta, fresh soup, puff pastry, shortcrust pastry, filo pastry, pizza dough, falafel,
    trifle, cheesecake, chocolate mousse, fresh gravy
  `,
  TINS: `
    chopped tomato, plum tomato, tomato puree, tomato paste, passata, sun dried tomato, baked bean, beans,
    kidney bean, black bean, butter bean, cannellini bean, haricot bean, borlotti bean, pinto bean, chickpea,
    lentil, tuna, tuna chunks, tinned salmon, sardine, anchovy, pilchard, corned beef, spam, coconut milk,
    coconut cream, olive, caper, gherkin, pickled onion, pickle, sauerkraut, roasted pepper, spaghetti hoops,
    fruit cocktail, peach slices, pineapple chunks, pineapple rings, mushy pea, hot dog, evaporated milk
  `,
  SAUCES: `
    sauce, ketchup, tomato ketchup, brown sauce, hp sauce, mayonnaise, mayo, mustard, salad cream, vinegar,
    balsamic, balsamic vinegar, soy sauce, worcester sauce, worcestershire sauce, hot sauce, sriracha, tabasco,
    sweet chilli, sweet chilli sauce, bbq sauce, pasta sauce, curry sauce, curry paste, pesto, chutney, relish,
    piccalilli, cranberry sauce, mint sauce, apple sauce, tartare sauce, horseradish, salad dressing, dressing,
    mirin, fish sauce, oyster sauce, hoisin, teriyaki, tahini, harissa, miso, marinade, salsa, dolmio,
    chilli jam, garlic paste, ginger paste, gochujang
  `,
  PASTA_RICE: `
    pasta, spaghetti, penne, fusilli, macaroni, tagliatelle, linguine, lasagne, lasagna, lasagne sheet, orzo,
    farfalle, rigatoni, conchiglie, gnocchi, rice, basmati, arborio, risotto rice, microwave rice, noodle,
    egg noodle, rice noodle, pot noodle, ramen, couscous, quinoa, bulgur wheat, pearl barley, polenta, vermicelli
  `,
  SOUPS: `
    soup, cup a soup, stock, stock cube, stock pot, chicken stock, beef stock, vegetable stock, bouillon, oxo,
    gravy, gravy granules, bisto, taco, taco shell, taco kit, fajita kit, fajita mix, seasoning mix, poppadom,
    stuffing, stuffing mix, instant mash, smash, yorkshire pudding mix, nori
  `,
  BAKING: `
    oil, olive oil, vegetable oil, sunflower oil, rapeseed oil, sesame oil, coconut oil, flour, self raising flour,
    plain flour, cornflour, corn flour, sugar, caster sugar, icing sugar, brown sugar, yeast, baking powder,
    bicarbonate of soda, bicarb, baking soda, vanilla, vanilla extract, cocoa powder, cooking chocolate,
    chocolate chips, golden syrup, treacle, condensed milk, ground almond, flaked almond, raisin, sultana,
    currant, desiccated coconut, icing, sprinkles, food colouring, gelatine, suet, custard, custard powder,
    jelly, breadcrumb, panko, salt, sea salt, black pepper, white pepper, peppercorn, spice, herb,
    mixed herbs, oregano, thyme, rosemary, sage, bay leaf, dried basil, cumin, turmeric, paprika, smoked paprika,
    cinnamon, nutmeg, clove, cardamom, garam masala, curry powder, chilli powder, chilli flakes, cayenne,
    cayenne pepper, garlic powder, onion powder, garlic granules, ground ginger, ground coriander,
    coriander seed, mustard seed, fennel seed, star anise, five spice, 5 spice, allspice, saffron, seasoning,
    sweetener, sesame seed
  `,
  BREAKFAST: `
    cereal, cornflakes, corn flakes, weetabix, shreddies, shredded wheat, cheerios, coco pops, rice krispies,
    special k, granola, muesli, porridge, porridge oats, oats, oat, oatmeal, bran flakes, jam, marmalade, honey,
    peanut butter, almond butter, nutella, chocolate spread, biscoff spread, marmite, bovril, lemon curd,
    maple syrup, pop tarts, spread
  `,
  SNACKS: `
    crisps, crisp, doritos, pringles, tortilla chips, nachos, popcorn, pretzel, nut, peanut, cashew, almond,
    walnut, pistachio, pecan, hazelnut, brazil nut, pine nut, trail mix, seeds, biscuit, cookie, digestive,
    hobnobs, rich tea, shortbread, jaffa cakes, oreo, cracker, cream cracker, oatcake, rice cake, breadstick,
    ryvita, chocolate, chocolate bar, chocolate biscuit, kitkat, sweets, haribo, mints, polo mints, chewing gum,
    gum, marshmallow, cereal bar, protein bar, flapjack, brownie, dates, prunes, dried apricots, dried fruit,
    fudge, toffee, mince pie
  `,
  HOT_DRINKS: `
    tea, tea bag, teabag, green tea, herbal tea, peppermint tea, coffee, instant coffee, ground coffee,
    coffee beans, coffee pods, hot chocolate, horlicks, ovaltine, coffee filter
  `,
  DRINKS: `
    juice, orange juice, apple juice, lemon juice, lime juice, orange squash, blackcurrant squash,
    summer fruits squash, robinsons, ribena, vimto, cordial, smoothie, water, sparkling water, coke, coca cola,
    cola, pepsi, lemonade, sprite, fanta, 7up, dr pepper, irn bru, ginger beer, ginger ale, tonic, tonic water,
    soda water, energy drink, red bull, monster, lucozade, milkshake, fizzy drink, pop, soft drink, drink, kombucha
  `,
  ALCOHOL: `
    beer, lager, ale, cider, stout, guinness, wine, red wine, white wine, rose wine, prosecco, champagne, cava,
    vodka, gin, rum, whisky, whiskey, brandy, tequila, baileys, port, sherry, liqueur, pimms, aperol
  `,
  FROZEN: `
    ice cream, ice lolly, ice lollies, lolly, magnum, sorbet, ice cube, ice, oven chips, chips, fish finger,
    chicken nugget, nugget, chicken kiev, kiev, potato waffle, hash brown, potato smiley,
    yorkshire pudding, onion rings, viennetta, arctic roll, scampi, potato wedges
  `,
  HOUSEHOLD: `
    toilet roll, loo roll, toilet paper, kitchen roll, kitchen towel, tissue, bin bag, bin liner, food bag,
    freezer bag, sandwich bag, foil, tin foil, cling film, clingfilm, baking paper, greaseproof paper,
    washing up liquid, fairy liquid, dishwasher tablet, dishwasher salt, rinse aid, washing powder,
    washing liquid, washing capsules, laundry, detergent, fabric softener, fabric conditioner, comfort, bleach,
    toilet cleaner, toilet duck, cleaner, cleaning spray, antibacterial spray, surface wipes, disinfectant,
    dettol, zoflora, polish, sponge, scourer, cloth, dishcloth, j cloth, rubber gloves, air freshener, candle,
    matches, lighter, battery, light bulb, lightbulb, limescale remover, stain remover, vanish, paper plate,
    napkin, straw, wrapping paper, sellotape, birthday card, card
  `,
  TOILETRIES: `
    shampoo, conditioner, shower gel, body wash, bubble bath, soap, hand wash, handwash, hand soap,
    hand sanitiser, toothpaste, toothbrush, mouthwash, dental floss, floss, deodorant, antiperspirant, razor,
    shaving foam, shaving gel, moisturiser, face wash, face cream, hand cream, sun cream, suncream, lip balm,
    vaseline, cotton wool, cotton bud, cotton pad, make up remover, face wipes, hair gel, hairspray, hair dye,
    tampon, sanitary towel, sanitary pad, panty liner, plaster, paracetamol, ibuprofen, aspirin, calpol,
    cough sweets, cough medicine, throat sweets, strepsils, antihistamine, vitamin, multivitamin, condom,
    contact lens solution, lemsip, gaviscon, rennie
  `,
  BABY: `
    nappy, baby wipes, wet wipes, wipes, baby food, baby milk, formula, formula milk, infant formula, baby rice,
    baby porridge, baby oil, baby shampoo, baby lotion, dummy, sudocrem, pull ups
  `,
  PETS: `
    cat food, dog food, cat litter, cat treats, dog treats, dog biscuits, dog chews, dog bone, dreamies, whiskas,
    felix, pedigree, bird seed, bird food, fish food, rabbit food, hamster food, hay, poo bags, dog poo bags,
    pet food, kitten food, puppy food, fat balls
  `,
};

/** Open Food Facts tags for each section. Products carry broad and narrow tags together, so the first match wins. */
export const TAG_RULES = [
  ['FROZEN', ['frozen-foods', 'ice-creams-and-sorbets', 'ice-creams']],
  ['BABY', ['baby-foods', 'baby-milks']],
  ['PETS', ['pet-food']],
  ['ALCOHOL', ['alcoholic-beverages', 'beers', 'wines']],
  ['HOT_DRINKS', ['coffees', 'teas', 'hot-beverages']],
  ['SOUPS', ['soups', 'bouillons', 'stocks', 'gravies', 'meal-kits']],
  ['TINS', ['canned-foods', 'fermented-vegetables', 'olives', 'pickles']],
  ['CHILLED', ['meals', 'pizzas', 'sandwiches', 'hummus', 'dips', 'tofu', 'meat-alternatives']],
  ['BREAKFAST', ['breakfast-cereals', 'spreads', 'sweet-spreads', 'honeys', 'jams']],
  ['SAUCES', ['sauces', 'condiments-and-sauces', 'vinegars', 'mustards']],
  ['DAIRY', ['dairies', 'milks', 'cheeses', 'yogurts', 'butters', 'eggs', 'dairy-substitutes', 'plant-based-milk-alternatives']],
  ['FISH', ['seafood', 'fishes', 'fishes-and-their-products']],
  ['MEAT', ['meats', 'meats-and-their-products', 'prepared-meats', 'poultries', 'sausages', 'hams']],
  ['SNACKS', ['snacks', 'sweet-snacks', 'salty-snacks', 'biscuits', 'biscuits-and-cakes', 'confectioneries', 'chocolates', 'crisps', 'nuts']],
  ['BAKERY', ['breads', 'viennoiseries', 'pastries', 'cakes']],
  ['DRINKS', ['beverages', 'waters', 'juices-and-nectars', 'sodas']],
  ['PASTA_RICE', ['pastas', 'rices', 'noodles', 'cereal-grains']],
  ['BAKING', ['fats', 'vegetable-oils', 'flours', 'sugars', 'spices', 'aromatic-herbs', 'condiments', 'salts', 'baking-decorations', 'cooking-helpers', 'sweeteners']],
  ['PRODUCE', ['fresh-vegetables', 'fresh-fruits', 'vegetables', 'fruits', 'fruits-and-vegetables-based-foods']],
];
